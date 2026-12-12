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

  it('ducks speech independently of mute, volume and playback', () => {
    const master = engine['masterGain'].gain;
    const speech = engine['speechGain'].gain;
    const ramp = vi.spyOn(speech, 'linearRampToValueAtTime');
    const masterRamp = vi.spyOn(master, 'linearRampToValueAtTime');
    engine.setSpeechMode(true);
    expect(ramp).toHaveBeenLastCalledWith(0.3, 0.25);
    engine.toggleMasterMute();
    engine.setMasterVolume(0.56);
    engine.setSpeechMode(false);
    expect(ramp).toHaveBeenLastCalledWith(1, 0.25);
    expect(masterRamp).toHaveBeenLastCalledWith(0, 0.05);
    expect(engine.getMasterMuted()).toBe(true);
    expect(engine.getMasterVolume()).toBe(0.56);
    expect(engine.getStates()[0].isPlaying).toBe(true);
    engine.toggleMasterMute();
    expect(masterRamp).toHaveBeenLastCalledWith(0.56, 0.05);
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
