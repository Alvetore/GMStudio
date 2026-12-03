import { describe, expect, it } from 'vitest';
import {
  resolveEncounterSound,
  shouldAutoPlayEncounterSound,
  ENCOUNTER_SOUND_CROSSFADE_DEFAULT,
} from './encounterSound';
import { Preset } from '../types';

const presets: Preset[] = [
  { id: 'preset-battle', name: 'Битва', slots: [] },
  { id: 'preset-dungeon', name: 'Подземелье', slots: [] },
];

describe('resolveEncounterSound', () => {
  it('returns null for an encounter without a link', () => {
    const action = resolveEncounterSound({}, presets);
    expect(action.preset).toBeNull();
    expect(action.crossfadeSec).toBe(ENCOUNTER_SOUND_CROSSFADE_DEFAULT);
  });

  it('resolves the linked preset by id', () => {
    const action = resolveEncounterSound({ soundPresetId: 'preset-battle' }, presets);
    expect(action.preset?.id).toBe('preset-battle');
    expect(action.crossfadeSec).toBe(ENCOUNTER_SOUND_CROSSFADE_DEFAULT);
  });

  it('degrades to a silent no-op when the preset was deleted', () => {
    const action = resolveEncounterSound({ soundPresetId: 'preset-missing' }, presets);
    expect(action.preset).toBeNull();
  });

  it('clamps a custom crossfade and heals invalid values', () => {
    expect(resolveEncounterSound({ soundPresetId: 'p', soundCrossfadeSec: 30 }, presets).crossfadeSec).toBe(5);
    expect(resolveEncounterSound({ soundPresetId: 'p', soundCrossfadeSec: 0 }, presets).crossfadeSec).toBe(0);
    expect(
      resolveEncounterSound({ soundPresetId: 'p', soundCrossfadeSec: Number.NaN }, presets).crossfadeSec
    ).toBe(ENCOUNTER_SOUND_CROSSFADE_DEFAULT);
  });

  it('handles an undefined encounter', () => {
    expect(resolveEncounterSound(undefined, presets).preset).toBeNull();
  });
});

describe('shouldAutoPlayEncounterSound', () => {
  it('is false without a link', () => {
    expect(shouldAutoPlayEncounterSound({})).toBe(false);
    expect(shouldAutoPlayEncounterSound(undefined)).toBe(false);
  });

  it('defaults to true when soundAutoPlay is not set (legacy encounters)', () => {
    expect(shouldAutoPlayEncounterSound({ soundPresetId: 'preset-battle' })).toBe(true);
  });

  it('respects an explicit flag', () => {
    expect(
      shouldAutoPlayEncounterSound({ soundPresetId: 'preset-battle', soundAutoPlay: false })
    ).toBe(false);
    expect(
      shouldAutoPlayEncounterSound({ soundPresetId: 'preset-battle', soundAutoPlay: true })
    ).toBe(true);
  });
});
