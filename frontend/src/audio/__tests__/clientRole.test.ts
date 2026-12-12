// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from 'vitest';
import { getApiToken, getClientRole, getWebSocketUrl, initClientContext } from '../clientRole';
import { localApiUrl } from '../androidBridge';

const TOKEN = 'tok-123';

function setLocation(url: string) {
  window.location.href = url;
}

beforeEach(() => {
  sessionStorage.clear();
  setLocation('http://localhost:3000/');
});

describe('initClientContext', () => {
  it('captures ?token= into sessionStorage and strips it from the address bar', () => {
    setLocation(`http://localhost:3000/?token=${TOKEN}`);
    initClientContext();
    expect(sessionStorage.getItem('rpg_api_token')).toBe(TOKEN);
    expect(window.location.search).toBe('');
    expect(getApiToken()).toBe(TOKEN);
  });

  it('stores the role only for known values', () => {
    setLocation('http://localhost:3000/?role=host');
    initClientContext();
    expect(sessionStorage.getItem('rpg_client_role')).toBe('host');

    sessionStorage.clear();
    setLocation('http://localhost:3000/?role=bogus');
    initClientContext();
    expect(sessionStorage.getItem('rpg_client_role')).toBe(null);
  });

  it('drops a previously stored role when the page is opened without ?role=', () => {
    // A tab that once previewed the remote console must get the local
    // player (and the combat tracker) back on a plain address.
    setLocation('http://127.0.0.1:8000/?role=remote');
    initClientContext();
    expect(getClientRole()).toBe('remote');

    setLocation('http://127.0.0.1:8000/');
    initClientContext();
    expect(getClientRole()).toBe('host');

    // A LAN page is still a remote console without the parameter
    setLocation('http://192.168.0.2:8000/');
    initClientContext();
    expect(getClientRole()).toBe('remote');
  });

  it('moves the Android #rpg_token fragment into a cookie and clears the hash', () => {
    setLocation('http://localhost:8765/#rpg_token=local-secret');
    initClientContext();
    expect(document.cookie).toContain('rpg_local_token=local-secret');
    expect(window.location.hash).toBe('');
  });
});

describe('getClientRole', () => {
  it('defaults to host on loopback and remote on LAN hosts', () => {
    setLocation('http://127.0.0.1:8000/');
    expect(getClientRole()).toBe('host');
    setLocation('http://localhost:8000/');
    expect(getClientRole()).toBe('host');
    setLocation('http://192.168.0.2:8000/');
    expect(getClientRole()).toBe('remote');
  });

  it('prefers the stored role over the hostname default', () => {
    setLocation('http://localhost:8000/');
    sessionStorage.setItem('rpg_client_role', 'remote');
    expect(getClientRole()).toBe('remote');
  });
});

describe('getWebSocketUrl', () => {
  it('keeps the original desktop storage origin when the server port moves', () => {
    setLocation('http://127.0.0.1:8000/?wsPort=8002&token=example');
    initClientContext();
    expect(window.location.origin).toBe('http://127.0.0.1:8000');
    expect(getWebSocketUrl('host')).toBe('ws://127.0.0.1:8002/ws?role=host&token=example');
    setLocation('http://192.168.0.2:8000/?wsPort=8002');
    expect(getWebSocketUrl('remote')).toContain('192.168.0.2:8000/');
  });

  it('uses the Android fallback port only for the local API', () => {
    setLocation('http://127.0.0.1:8765/');
    window.RPGAndroid = { getMode: () => 'local', getLocalPort: () => 43210 } as typeof window.RPGAndroid;
    try {
      expect(localApiUrl('/api/library')).toBe('http://127.0.0.1:43210/api/library');
      expect(window.location.port).toBe('8765');
      setLocation('http://192.168.1.1:8000/');
      expect(localApiUrl('/api/library')).toBe('/api/library');
    } finally {
      delete window.RPGAndroid;
    }
  });
  it('appends role and token query params on ws pages', () => {
    setLocation('http://192.168.0.2:8000/mixer');
    sessionStorage.setItem('rpg_api_token', TOKEN);
    expect(getWebSocketUrl('remote')).toBe(
      `ws://192.168.0.2:8000/ws?role=remote&token=${TOKEN}`
    );
  });

  it('uses wss on https pages and omits a missing token', () => {
    setLocation('https://192.168.0.2:8443/');
    expect(getWebSocketUrl('host')).toBe('wss://192.168.0.2:8443/ws?role=host');
  });
});
