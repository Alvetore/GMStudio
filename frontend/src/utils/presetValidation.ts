import type { Preset } from '../types';

function optionalString(value: unknown) {
  return value == null || typeof value === 'string';
}

function inRange(value: unknown, min: number, max: number) {
  return value === undefined || (typeof value === 'number' && value >= min && value <= max);
}

export function isPreset(value: unknown): value is Omit<Preset, 'id'> & { id?: string } {
  if (!value || typeof value !== 'object') return false;
  const preset = value as Partial<Preset>;
  return (preset.id === undefined || typeof preset.id === 'string') &&
    typeof preset.name === 'string' && !!preset.name.trim() &&
    [preset.description, preset.category, preset.icon].every(optionalString) &&
    Array.isArray(preset.slots) && preset.slots.every((slot) =>
      slot && Number.isInteger(slot.slotIndex) && slot.slotIndex >= 0 && slot.slotIndex < 16 &&
      [slot.trackId, slot.title, slot.filename].every(optionalString) &&
      (slot.active === undefined || typeof slot.active === 'boolean') &&
      (slot.loop === undefined || typeof slot.loop === 'boolean') &&
      inRange(slot.volume, 0, 1) && inRange(slot.pan, -1, 1) && inRange(slot.playbackRate, 0.25, 4)
    );
}
