import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SoundEngine } from '../SoundEngine';

class TestContext {
  state = 'running';
  currentTime = 0;
  createGain() {
    return { connect() {}, gain: {
      value: 1, setValueAtTime() {}, linearRampToValueAtTime() {}, cancelScheduledValues() {},
    }};
  }
  createAnalyser() { return { connect() {}, frequencyBinCount: 32, getByteFrequencyData() {} }; }
  createMediaElementSource() { return { connect() {} }; }
  async close() {}
}

class TestAudio {
  duration = 60;
  addEventListener() {}
  load() {}
  pause() {}
  async play() {}
}

const scene = (title: string) => [{title, filename: title + '.mp3', slotIndex: 0, active: true}];

describe('local preset playback', () => {
  let engine: SoundEngine;
  beforeEach(async () => {
    vi.useFakeTimers();
    vi.stubGlobal('AudioContext', TestContext);
    vi.stubGlobal('Audio', TestAudio);
    vi.stubGlobal('requestAnimationFrame', () => 1);
    vi.stubGlobal('cancelAnimationFrame', () => {});
    engine = new SoundEngine(1);
    await engine.applyPreset(scene('initial'), 3);
    expect(engine.getStates()[0].isPlaying).toBe(true);
  });

  afterEach(() => {
    engine.destroy();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('keeps the playhead of a paused track when stopping the mixer', () => {
    engine.togglePlay(0);
    engine.seek(0, 12);
    engine.stopAll(0);
    expect(engine.getStates()[0]).toMatchObject({ isPlaying: false, currentTime: 12 });
  });

  it.each(['stop', 'destroy', 'replace'])('invalidates an old fade on %s', async (action) => {
    const pending = engine.applyPreset(scene('cancelled'), 1);
    if (action === 'replace') await engine.applyPreset(scene('new'), 0);
    if (action === 'stop') engine.stopAll(0);
    if (action === 'destroy') engine.destroy();
    await vi.advanceTimersByTimeAsync(1500);
    await pending;
    expect(engine.getStates()[0]).toMatchObject({
      title: action === 'replace' ? 'new' : 'initial',
      isPlaying: action === 'replace',
    });
  });
});
