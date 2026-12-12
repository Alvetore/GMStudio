export type ClientRole = 'host' | 'remote';

const ROLE_KEY = 'rpg_client_role';
const TOKEN_KEY = 'rpg_api_token';
const LOCAL_TOKEN_COOKIE = 'rpg_local_token';

function isLoopbackHost(hostname: string): boolean {
  return hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '::1';
}

/**
 * Capture ?token= and ?role= once at startup. The desktop app is the
 * authoritative player; phones/tablets on a LAN IP default to remote.
 * The token is removed from the address bar but kept in sessionStorage.
 */
export function initClientContext(): void {
  const url = new URL(window.location.href);
  const token = url.searchParams.get('token');
  const role = url.searchParams.get('role');

  // The Android shell serves the app from a loopback HTTP server. The random
  // per-launch token arrives in the URL fragment (never sent to the server),
  // then becomes a same-origin cookie so audio requests are authenticated too.
  const hashParams = new URLSearchParams(url.hash.startsWith('#') ? url.hash.slice(1) : '');
  const localToken = hashParams.get('rpg_token');
  if (localToken) {
    document.cookie = `${LOCAL_TOKEN_COOKIE}=${encodeURIComponent(localToken)}; path=/; SameSite=Lax`;
    url.hash = '';
  }

  if (token) {
    sessionStorage.setItem(TOKEN_KEY, token);
    url.searchParams.delete('token');
  }
  if (role === 'host' || role === 'remote') {
    sessionStorage.setItem(ROLE_KEY, role);
  } else {
    // Opening the page without ?role= starts afresh, so the hostname default
    // applies again. Without this reset a tab that once previewed the remote
    // console (loopback + ?role=remote) would keep that role for its whole
    // lifetime: no local player and, on the GM's machine, no combat tracker.
    sessionStorage.removeItem(ROLE_KEY);
  }
  if (token || role || localToken) {
    const cleanUrl = `${url.pathname}${url.search}${url.hash}`;
    window.history.replaceState({}, '', cleanUrl);
  }
}

export function getApiToken(): string {
  const fromUrl = new URLSearchParams(window.location.search).get('token');
  if (fromUrl) {
    sessionStorage.setItem(TOKEN_KEY, fromUrl);
    return fromUrl;
  }
  return sessionStorage.getItem(TOKEN_KEY) || '';
}

export function getClientRole(): ClientRole {
  const stored = sessionStorage.getItem(ROLE_KEY);
  if (stored === 'host' || stored === 'remote') {
    return stored;
  }
  return isLoopbackHost(window.location.hostname) ? 'host' : 'remote';
}

export function getWebSocketUrl(role: ClientRole): string {
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  const params = new URLSearchParams({ role });
  const token = getApiToken();
  if (token) {
    params.set('token', token);
  }
  // Electron intercepts HTTP for a busy port, but WebSockets connect directly.
  const endpoint = new URL(window.location.href);
  const fallback = endpoint.searchParams.get('wsPort');
  if (endpoint.origin === 'http://127.0.0.1:8000' && fallback && /^800[1-9]$/.test(fallback)) {
    endpoint.port = fallback;
  }
  return `${protocol}//${endpoint.host}/ws?${params.toString()}`;
}
