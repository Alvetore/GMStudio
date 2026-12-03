import { Encounter } from '../types/combat';
import { Preset } from '../types';

export const ENCOUNTER_SOUND_AUTOPLAY_DEFAULT = true;
export const ENCOUNTER_SOUND_CROSSFADE_DEFAULT = 1.5;
export const ENCOUNTER_SOUND_CROSSFADE_MAX = 5;

export interface EncounterSoundAction {
  /** Preset to apply, or null when the encounter has no usable sound link. */
  preset: Preset | null;
  /** Crossfade duration in seconds (0 = instant switch). */
  crossfadeSec: number;
}

/**
 * Resolve the sound preset linked to an encounter.
 *
 * Pure function on purpose (unit-tested): both the "start combat" flow and
 * the "play atmosphere" card button go through it, and every edge case
 * (no link, autoplay disabled, missing/deleted preset) must degrade to a
 * silent no-op instead of blocking the encounter launch.
 */
export function resolveEncounterSound(
  encounter: Pick<Encounter, 'soundPresetId' | 'soundAutoPlay' | 'soundCrossfadeSec'> | undefined,
  presets: Preset[]
): EncounterSoundAction {
  if (!encounter || !encounter.soundPresetId) {
    return { preset: null, crossfadeSec: ENCOUNTER_SOUND_CROSSFADE_DEFAULT };
  }

  const preset = presets.find((p) => p.id === encounter.soundPresetId) || null;

  return {
    preset,
    crossfadeSec: clampCrossfade(encounter.soundCrossfadeSec),
  };
}

/** Should the linked preset start automatically when combat begins? */
export function shouldAutoPlayEncounterSound(
  encounter: Pick<Encounter, 'soundPresetId' | 'soundAutoPlay'> | undefined
): boolean {
  if (!encounter || !encounter.soundPresetId) return false;
  return encounter.soundAutoPlay === undefined
    ? ENCOUNTER_SOUND_AUTOPLAY_DEFAULT
    : encounter.soundAutoPlay !== false;
}

function clampCrossfade(value: number | undefined): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
    return ENCOUNTER_SOUND_CROSSFADE_DEFAULT;
  }
  return Math.min(value, ENCOUNTER_SOUND_CROSSFADE_MAX);
}
