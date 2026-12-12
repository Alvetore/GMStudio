import { describe, expect, it } from 'vitest';
import { isPreset } from './presetValidation';

describe('preset validation', () => {
  it('accepts regular scenes and optional desktop fields', () => {
    expect(isPreset({ name: 'Лес', slots: [{ slotIndex: 0, trackId: null, filename: 'a.wav' }] })).toBe(true);
    expect(isPreset({ id: 'empty', name: 'Пауза', slots: [] })).toBe(true);
  });

  it('rejects a missing slot list and invalid channel data', () => {
    expect(isPreset({ name: 'Broken' })).toBe(false);
    for (const slot of [null, {}, { slotIndex: 0.5 }, { slotIndex: 16 },
      { slotIndex: 0, volume: 2 }, { slotIndex: 0, active: 'false' }, { slotIndex: 0, title: {} }]) {
      expect(isPreset({ name: 'Broken', slots: [slot] })).toBe(false);
    }
  });
});
