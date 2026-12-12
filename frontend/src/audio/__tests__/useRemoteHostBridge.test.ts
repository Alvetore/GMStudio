import { renderHook } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { useRemoteHostBridge } from '../useRemoteHostBridge';
import type { ISoundEngine } from '../SoundEngine';

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('reconnects after a network failure but yields to a replacement host', () => {
  vi.useFakeTimers();
  const sockets: WebSocket[] = [];
  vi.stubGlobal('WebSocket', class {
    constructor() { sockets.push(this as unknown as WebSocket); }
    close() {}
  });
  const engine = { subscribe: () => () => {} } as unknown as ISoundEngine;
  const { unmount } = renderHook(() => useRemoteHostBridge({
    engine, library: [], isMasterMuted: false, onMasterVolumeChange: vi.fn(), setIsMasterMuted: vi.fn(),
  }));
  expect(sockets).toHaveLength(1);
  sockets[0].onclose!(new CloseEvent('close', { code: 1006 }));
  vi.advanceTimersByTime(2000);
  expect(sockets).toHaveLength(2);
  sockets[1].onclose!(new CloseEvent('close', { code: 4000 }));
  vi.advanceTimersByTime(6000);
  expect(sockets).toHaveLength(2);
  unmount();
});
