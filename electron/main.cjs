const { app, BrowserWindow, dialog, shell } = require('electron');
const path = require('path');
const crypto = require('crypto');
const { spawn, execFileSync } = require('child_process');
const http = require('http');
const net = require('net');
const fs = require('fs');

// Keep app.getPath('userData') predictable and aligned with run.py
// (%APPDATA%\RPGSoundscape\storage) so both launch methods share data.
app.setName('RPGSoundscape');

let mainWindow = null;
let pythonProcess = null;
let backendLogs = [];
let backendToken = crypto.randomBytes(32).toString('base64url');
let isQuitting = false;

function getRootDir() {
  if (app.isPackaged) {
    const resPath = process.resourcesPath;
    if (
      fs.existsSync(path.join(resPath, 'backend-dist', 'rpg_backend.exe')) ||
      fs.existsSync(path.join(resPath, 'backend', 'app.py'))
    ) {
      return resPath;
    }
    const exeDir = path.dirname(process.execPath);
    if (
      fs.existsSync(path.join(exeDir, 'backend-dist', 'rpg_backend.exe')) ||
      fs.existsSync(path.join(exeDir, 'backend', 'app.py'))
    ) {
      return exeDir;
    }
  }
  return path.resolve(__dirname, '..');
}

const ROOT_DIR = getRootDir();
const PREFERRED_PORT = 8000;
const UI_ORIGIN = `http://127.0.0.1:${PREFERRED_PORT}`;
// The backend actually binds this port; it changes when 8000 is taken.
let backendPort = PREFERRED_PORT;

function getBundledBackend() {
  const candidates = [
    path.join(ROOT_DIR, 'backend-dist', 'rpg_backend.exe'),
    path.join(ROOT_DIR, 'backend', 'bin', 'rpg_backend.exe'),
  ];
  return candidates.find((candidate) => fs.existsSync(candidate)) || '';
}

function getBundledWorker() {
  const candidates = [
    path.join(ROOT_DIR, 'backend-dist', 'rpg_yt_worker.exe'),
    path.join(ROOT_DIR, 'backend', 'bin', 'rpg_yt_worker.exe'),
  ];
  return candidates.find((candidate) => fs.existsSync(candidate)) || '';
}

function getRuntimeBinDir() {
  return path.join(ROOT_DIR, 'backend', 'bin');
}

function getDataDir() {
  return path.join(app.getPath('userData'), 'storage');
}

function readBackendToken() {
  try {
    const tokenPath = path.join(getDataDir(), 'data', '.api_token');
    return fs.readFileSync(tokenPath, 'utf8').trim();
  } catch (e) {
    return '';
  }
}

function appendLog(line) {
  const formatted = `[${new Date().toLocaleTimeString()}] ${line}`;
  backendLogs.push(formatted);
  if (backendLogs.length > 50) backendLogs.shift();
  try {
    const logPath = path.join(app.getPath('userData'), 'backend_startup.log');
    fs.appendFileSync(logPath, formatted + '\n');
  } catch (e) {}
  console.log(line);
}

function testPython(candidate) {
  try {
    const pyDir = candidate.includes('\\') ? path.dirname(candidate) : '';
    let env = { ...process.env };
    if (pyDir) {
      env.PATH = `${pyDir};${path.join(pyDir, 'Scripts')};${path.join(pyDir, 'Library', 'bin')};${env.PATH || ''}`;
    }
    const res = execFileSync(candidate, ['-c', 'import fastapi, yt_dlp, uvicorn, multipart; print("OK")'], {
      timeout: 3500,
      encoding: 'utf-8',
      env: env,
      stdio: ['ignore', 'pipe', 'ignore'],
    });
    return res && res.trim().includes('OK');
  } catch (e) {
    return false;
  }
}

function findPython() {
  const userProfile = process.env.USERPROFILE || '';
  const localAppData = process.env.LOCALAPPDATA || '';

  const candidates = [
    // 1. Modern standalone Python (3.11+ required by yt-dlp 2026.x)
    path.join(localAppData, 'Python', 'pythoncore-3.14-64', 'python.exe'),
    path.join(localAppData, 'Python', 'pythoncore-3.13-64', 'python.exe'),
    path.join(localAppData, 'Programs', 'Python', 'Python314', 'python.exe'),
    path.join(localAppData, 'Programs', 'Python', 'Python313', 'python.exe'),
    path.join(localAppData, 'Programs', 'Python', 'Python312', 'python.exe'),
    path.join(localAppData, 'Programs', 'Python', 'Python311', 'python.exe'),
    path.join(localAppData, 'Programs', 'Python', 'Python310', 'python.exe'),
    // 2. Conda installations
    path.join(userProfile, 'miniconda3', 'python.exe'),
    path.join(userProfile, 'anaconda3', 'python.exe'),
    // 3. Fallback
    'python',
    'py'
  ];

  // First pass: find candidate that has all dependencies installed
  for (const candidate of candidates) {
    if (candidate.includes('\\') && !fs.existsSync(candidate)) continue;
    appendLog(`Testing Python candidate: ${candidate}`);
    if (testPython(candidate)) {
      appendLog(`Verified Python with all dependencies: ${candidate}`);
      return candidate;
    }
  }

  // Second pass: fallback to any existing Python interpreter
  for (const candidate of candidates) {
    if (candidate.includes('\\')) {
      if (fs.existsSync(candidate)) {
        appendLog(`Fallback to existing Python: ${candidate}`);
        return candidate;
      }
    } else {
      return candidate;
    }
  }
  return 'python';
}

function checkServerReady(port) {
  return new Promise((resolve) => {
    const req = http.get(`http://127.0.0.1:${port}/health`, (res) => {
      let body = '';
      res.setEncoding('utf8');
      res.on('data', (chunk) => { body += chunk; });
      res.on('end', () => {
        resolve(res.statusCode === 200 && (body.includes('GM Studio') || body.includes('RPG Music')));
      });
    });
    req.on('error', () => resolve(false));
    req.setTimeout(2000, () => {
      req.abort();
      resolve(false);
    });
  });
}

async function waitForBackend(port, maxWaitMs = 25000) {
  const startTime = Date.now();
  while (Date.now() - startTime < maxWaitMs) {
    const ready = await checkServerReady(port);
    if (ready) return true;
    await new Promise((r) => setTimeout(r, 400));
  }
  return false;
}

function isPortFree(port) {
  // A bind probe is unreliable on Windows: libuv sets SO_REUSEADDR, which
  // there permits listening on a port another process already holds. Follow
  // run.py and test whether anyone accepts a loopback connection instead.
  return new Promise((resolve) => {
    const socket = net.connect({ port, host: '127.0.0.1' });
    const finish = (result) => {
      socket.destroy();
      resolve(result);
    };
    socket.once('connect', () => finish(false)); // someone answered: busy
    socket.once('error', () => finish(true)); // connection refused: free
    socket.setTimeout(1500, () => finish(true)); // filtered: assume free
  });
}

// Mirrors run.py find_available_port: when another program holds 8000 the
// backend and QR link use the next port. The window keeps its storage origin.
async function findAvailablePort(preferredPort = PREFERRED_PORT, attempts = 10) {
  for (let port = preferredPort; port < preferredPort + attempts; port++) {
    if (await isPortFree(port)) return port;
  }
  return preferredPort;
}

function wireBackendProcess(proc) {
  proc.stdout.on('data', (data) => {
    appendLog(`[Python]: ${data.toString().trim()}`);
  });

  proc.stderr.on('data', (data) => {
    appendLog(`[Python err]: ${data.toString().trim()}`);
  });

  proc.on('error', (err) => {
    appendLog(`[Python process error]: ${err.message}`);
  });

  proc.on('exit', (code, signal) => {
    appendLog(`[Python exit]: code=${code}, signal=${signal}`);
    pythonProcess = null;
  });
}

function startBackend() {
  return new Promise(async (resolve) => {
    appendLog('Starting backend initialization...');
    
    // Check if already running (e.g. from a previous instance or terminal)
    const alreadyUp = await checkServerReady(PREFERRED_PORT);
    if (alreadyUp) {
      const existingToken = readBackendToken();
      if (existingToken) {
        backendToken = existingToken;
        appendLog(`Backend is already alive on port ${PREFERRED_PORT}; reused its API token`);
      } else {
        appendLog(`Backend is already alive on port ${PREFERRED_PORT}, but its API token was not found`);
      }
      return resolve(true);
    }

    // Another program may hold port 8000 without speaking our /health.
    // Fall back to the next free port so the app can still start.
    backendPort = await findAvailablePort(PREFERRED_PORT);
    if (backendPort !== PREFERRED_PORT) {
      appendLog(`Port ${PREFERRED_PORT} is busy; starting the backend on port ${backendPort}`);
    }

    // Reuse the persisted token so an already paired phone stays authorized
    // after the desktop app restarts.
    const storedToken = readBackendToken();
    if (storedToken) {
      backendToken = storedToken;
      appendLog('Reusing persisted API token');
    } else {
      backendToken = crypto.randomBytes(32).toString('base64url');
    }

    const backendDir = path.join(ROOT_DIR, 'backend');
    const appPy = path.join(backendDir, 'app.py');
    const binDir = getRuntimeBinDir();
    const bundledBackend = getBundledBackend();
    const bundledWorker = getBundledWorker();

    try {
      fs.mkdirSync(backendDir, { recursive: true });
    } catch (e) {}

    let envPath = process.env.PATH || '';
    if (fs.existsSync(binDir)) {
      envPath = `${binDir};${envPath}`;
    }

    const baseEnv = {
      ...process.env,
      PORT: String(backendPort),
      PATH: envPath,
      RPG_DATA_DIR: getDataDir(),
      RPG_API_TOKEN: backendToken,
      RPG_BACKEND_DIR: backendDir,
      RPG_STATIC_DIR: path.join(ROOT_DIR, 'frontend', 'dist'),
      RPG_PARENT_PID: String(process.pid),
    };
    if (bundledWorker) {
      baseEnv.RPG_YT_WORKER_EXE = bundledWorker;
    }

    if (bundledBackend) {
      appendLog(`Spawning bundled backend: "${bundledBackend}" in cwd: "${backendDir}"`);
      try {
        pythonProcess = spawn(bundledBackend, [], {
          cwd: backendDir,
          env: baseEnv,
          stdio: 'pipe',
          windowsHide: true
        });
      } catch (spawnErr) {
        appendLog(`Bundled backend spawn exception: ${spawnErr.message}`);
        dialog.showErrorBox(
          'Ошибка запуска встроенного сервера',
          `Не удалось запустить встроенный backend:\n${spawnErr.message}`
        );
        return resolve(false);
      }

      wireBackendProcess(pythonProcess);
      const isReady = await waitForBackend(backendPort, 60000);
      appendLog(`Bundled backend ready status after wait: ${isReady}`);

      if (!isReady) {
        const logDump = backendLogs.slice(-25).join('\n');
        dialog.showErrorBox(
          'Ошибка запуска бэкенда',
          `Не удалось подключиться к встроенному серверу на порту ${backendPort}.\n\n` +
          `Файл: ${bundledBackend}\n\n` +
          `Журнал вывода:\n${logDump || 'Нет вывода'}`
        );
      }
      return resolve(isReady);
    }

    const pyExe = findPython();
    if (!fs.existsSync(appPy)) {
      appendLog(`ERROR: Backend entry script not found: ${appPy}`);
      dialog.showErrorBox(
        'Ошибка: файл сервера не найден',
        `Не найден файл запуска бэкенда:\n${appPy}\n\nROOT_DIR: ${ROOT_DIR}`
      );
      return resolve(false);
    }

    // Development fallback: use the detected Python installation.
    const pyDir = pyExe.includes('\\') ? path.dirname(pyExe) : '';
    if (pyDir) {
      const condaBins = [
        pyDir,
        path.join(pyDir, 'Scripts'),
        path.join(pyDir, 'Library', 'bin'),
        path.join(pyDir, 'Library', 'usr', 'bin')
      ];
      envPath = `${condaBins.join(';')};${envPath}`;
    }

    appendLog(`Spawning Python process: "${pyExe}" "${appPy}" in cwd: "${backendDir}"`);

    try {
      pythonProcess = spawn(pyExe, [appPy], {
        cwd: backendDir,
        env: {
          ...baseEnv,
          PATH: envPath,
          PYTHONPATH: backendDir,
          PYTHONUNBUFFERED: '1'
        },
        stdio: 'pipe',
        windowsHide: true
      });
    } catch (spawnErr) {
      appendLog(`Spawn exception: ${spawnErr.message}`);
      dialog.showErrorBox('Ошибка запуска Python', `Не удалось запустить процесс Python:\n${spawnErr.message}`);
      return resolve(false);
    }

    wireBackendProcess(pythonProcess);
    const isReady = await waitForBackend(backendPort, 60000);
    appendLog(`Backend ready status after wait: ${isReady}`);

    if (!isReady) {
      const logDump = backendLogs.slice(-25).join('\n');
      dialog.showErrorBox(
        'Ошибка запуска бэкенда',
        `Не удалось подключиться к локальному аудио-серверу на порту ${backendPort}.\n\n` +
        `Python: ${pyExe}\n` +
        `Скрипт: ${appPy}\n\n` +
        `Журнал вывода:\n${logDump || 'Нет вывода'}`
      );
    }

    resolve(isReady);
  });
}

function getAppIcon() {
  const candidates = [
    path.join(ROOT_DIR, 'icon.ico'),
    path.join(ROOT_DIR, 'frontend', 'dist', 'icon-512.png'),
    path.join(ROOT_DIR, 'frontend', 'public', 'icon-512.png'),
    path.join(__dirname, '..', 'icon.ico')
  ];
  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }
  return undefined;
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1360,
    height: 880,
    minWidth: 980,
    minHeight: 640,
    title: 'GM Studio — Трекер инициативы и звуковой пульт',
    backgroundColor: '#0c0e14',
    icon: getAppIcon(),
    autoHideMenuBar: true,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      webSecurity: true,
      backgroundThrottling: false,
    },
  });

  const query = new URLSearchParams({ token: backendToken });
  if (backendPort !== PREFERRED_PORT) {
    // Chromium keys localStorage by origin. Keep the historical URL even
    // when the backend had to bind a different port.
    const session = mainWindow.webContents.session;
    query.set('wsPort', String(backendPort));
    session.protocol.handle('http', (request) => {
      const target = new URL(request.url);
      if (target.origin !== UI_ORIGIN) {
        return session.fetch(request, { bypassCustomProtocolHandlers: true });
      }
      target.port = String(backendPort);
      const headers = new Headers(request.headers);
      headers.delete('host');
      headers.set('X-RPG-Token', backendToken);
      return session.fetch(target.href, {
        bypassCustomProtocolHandlers: true,
        method: request.method,
        headers,
        body: request.body,
        duplex: 'half',
      });
    });
  }
  const loadApp = () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.loadURL(`${UI_ORIGIN}/?${query}`);
    }
  };

  // The entry page used to reach the cache without a Cache-Control policy, so
  // a profile that ran an older build may still hold a "fresh" index.html
  // asking for asset files this build no longer ships. Drop the HTTP cache
  // before loading; everything is served from loopback anyway.
  mainWindow.webContents.session.clearCache().then(loadApp, (error) => {
    appendLog(`Could not clear the HTTP cache: ${error}`);
    loadApp();
  });

  function openSafeExternal(rawUrl) {
    if (!rawUrl) return;
    try {
      const parsed = new URL(rawUrl);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return;
      if (parsed.origin === UI_ORIGIN) return;
      void shell.openExternal(parsed.toString()).catch((err) => {
        console.error('Failed to open external URL:', err);
      });
    } catch {
      // Ignore malformed URLs
    }
  }

  // The application is a single local page. Open safe external http(s) links
  // in the OS browser instead of navigating the main window or opening popups.
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    openSafeExternal(url);
    return { action: 'deny' };
  });
  mainWindow.webContents.on('will-navigate', (event, url) => {
    if (!url.startsWith(UI_ORIGIN + '/')) {
      event.preventDefault();
      openSafeExternal(url);
    }
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

const gotSingleInstanceLock = app.requestSingleInstanceLock();

if (!gotSingleInstanceLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.show();
      mainWindow.focus();
    }
  });

  app.whenReady().then(async () => {
    appendLog('GM Studio starting up in Electron...');
    const started = await startBackend();
    if (!started || isQuitting) {
      cleanup();
      app.quit();
      return;
    }
    createWindow();

    app.on('activate', () => {
      if (!isQuitting && BrowserWindow.getAllWindows().length === 0) createWindow();
    });
  });
}

function cleanup() {
  const backend = pythonProcess;
  pythonProcess = null;
  if (!backend) return;
  if (backend.exitCode !== null || !backend.pid) return;
  appendLog('Terminating Python backend process...');
  try {
    if (process.platform === 'win32') {
      // The bundled backend is a PyInstaller onefile: the spawned process is
      // a bootloader whose child is the real server. taskkill has to finish
      // before this process exits; spawned without waiting it dies with
      // Electron after the bootloader alone, and the server keeps port 8000
      // and the data directory.
      execFileSync('taskkill', ['/pid', String(backend.pid), '/f', '/t'], {
        windowsHide: true,
        timeout: 10000,
        stdio: 'ignore',
      });
    } else {
      backend.kill('SIGINT');
    }
  } catch (e) {
    appendLog(`Error stopping backend: ${e.message}`);
  }
}

app.on('window-all-closed', () => {
  isQuitting = true;
  cleanup();
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

app.on('before-quit', () => {
  isQuitting = true;
  cleanup();
});

app.on('will-quit', () => {
  cleanup();
});

for (const signal of ['SIGINT', 'SIGTERM', 'SIGBREAK']) {
  process.on(signal, () => {
    isQuitting = true;
    cleanup();
    app.quit();
  });
}

process.on('exit', () => {
  cleanup();
});
