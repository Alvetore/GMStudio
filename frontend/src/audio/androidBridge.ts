export type AndroidMode = 'local' | 'remote';

interface RPGAndroidBridge {
  getMode(): string;
  getLocalPort?(): number;
  getVersion(): string;
  scanRemote(): void;
  scanTransfer(): void;
  connectRemote(url: string): void;
  openLocal(): void;
  /** Opens the native "Save as" dialog; the outcome arrives as an "rpg-android-saved" event with the same id. */
  saveFile(id: string, name: string, mimeType: string, content: string): void;
}

declare global {
  interface Window {
    RPGAndroid?: RPGAndroidBridge;
  }
}

export function isAndroidShell(): boolean {
  return typeof window !== 'undefined' && Boolean(window.RPGAndroid);
}

export function getAndroidMode(): AndroidMode {
  try {
    return window.RPGAndroid?.getMode() === 'remote' ? 'remote' : 'local';
  } catch {
    return 'local';
  }
}

export function isAndroidLocalMode(): boolean {
  return isAndroidShell() && getAndroidMode() === 'local';
}

// Keep the WebView on the original origin even when the audio server had
// to choose a different port. Other clients use same-origin URLs as usual.
export function localApiUrl(path: string): string {
  if (window.location.origin === 'http://127.0.0.1:8765' && isAndroidLocalMode()) {
    const port = window.RPGAndroid?.getLocalPort?.();
    if (port && port !== 8765) return `http://127.0.0.1:${port}${path}`;
  }
  return path;
}

export function apiFetch(path: string, options?: RequestInit): Promise<Response> {
  const url = localApiUrl(path);
  return url === path ? fetch(path, options) : fetch(url, { ...options, credentials: 'include' });
}

export function scanAndroidRemote(): void {
  window.RPGAndroid?.scanRemote();
}

export function scanAndroidTransfer(): void {
  window.RPGAndroid?.scanTransfer();
}

export function connectAndroidRemote(url: string): void {
  window.RPGAndroid?.connectRemote(url);
}

export function returnToAndroidLibrary(): void {
  window.RPGAndroid?.openLocal();
}
