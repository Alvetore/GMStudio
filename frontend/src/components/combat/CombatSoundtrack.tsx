import React, { useEffect, useState } from 'react';
import { Mic, Music, Square } from 'lucide-react';
import type { ISoundEngine } from '../../audio/SoundEngine';
import type { Preset } from '../../types';

interface Props {
  activeCount: number;
  /** Name of the preset that was applied last, or null for a hand-built mix. */
  presetName: string | null;
  stopOnEnd: boolean;
  onStop: () => void;
  onStopOnEndChange: (value: boolean) => void;
}

/**
 * "Now playing" control for the combat header: what the mixer is playing
 * right now, a one-click fade-out, and the "stop when combat is cleared"
 * option. It sits inside the tracker's top bar, so the combat tab needs no
 * extra bar of its own.
 */
export const CombatSoundtrack: React.FC<Props> = ({
  activeCount,
  presetName,
  stopOnEnd,
  onStop,
  onStopOnEndChange,
}) => {
  const playing = activeCount > 0;

  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
      <div
        className={`trk-sound-chip flex h-9 items-center gap-2 whitespace-nowrap rounded-xl border px-3 text-xs ${
          playing
            ? 'trk-sound-chip-playing border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
            : 'border-slate-700 bg-slate-950 text-slate-400'
        }`}
      >
        <Music className="h-4 w-4 shrink-0" />
        <span className="font-semibold">
          {playing
            ? `Играет: ${presetName || 'микшер'} · ${activeCount} кан.`
            : 'Музыка: тишина'}
        </span>
        {playing && (
          <button
            type="button"
            onClick={onStop}
            title="Плавно остановить музыку"
            aria-label="Остановить музыку"
            className="trk-sound-chip-stop ml-1 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-red-500/25 bg-red-500/10 text-red-300 transition hover:bg-red-500/20"
          >
            <Square className="h-3 w-3 fill-current" />
          </button>
        )}
      </div>

      <label className="flex h-9 cursor-pointer select-none items-center gap-1.5 whitespace-nowrap text-xs text-slate-400">
        <input
          type="checkbox"
          checked={stopOnEnd}
          onChange={(e) => onStopOnEndChange(e.target.checked)}
          className="h-3.5 w-3.5 accent-amber-500"
        />
        стоп музыки при сбросе боя
      </label>
    </div>
  );
};

interface GameSoundProps {
  presets: Preset[];
  current: Preset | null;
  playing: boolean;
  muted: boolean;
  volume: number;
  engine: ISoundEngine;
  onApply: (preset: Preset) => void;
  onStop: () => void;
}

export function GameSoundtrack({ presets, current, playing, muted, volume, engine, onApply, onStop }: GameSoundProps) {
  const [speech, setSpeech] = useState(false);
  useEffect(() => {
    if (!speech) return;
    engine.setSpeechMode?.(true);
    return () => engine.setSpeechMode?.(false);
  }, [engine, speech]);

  return (
    <section aria-label="Звуковые сцены" className="game-audio border-t border-slate-800 bg-slate-900">
      <div className="flex items-center gap-2 text-xs text-slate-400 mb-1.5">
        <Music size={14} className="shrink-0" />
        <span className="truncate">{playing ? current?.name || 'Микшер' : 'Звуковая сцена'}</span>
        <span className="ml-auto shrink-0" aria-live="polite">
          {muted || !volume ? 'Без звука' : speech ? 'Приглушено' : `Громкость · ${Math.round(volume * 100)}%`}
        </span>
      </div>
      <div className="flex items-center gap-1.5">
        {presets.length ? (
          <div className="flex flex-1 gap-1.5 overflow-x-auto">
            {presets.map(preset => (
              <button key={preset.id} aria-pressed={preset.id === current?.id} title={preset.name}
                className="game-btn max-w-full flex-[1_0_auto]"
                onClick={() => onApply(preset)}>
                <span className="truncate">{preset.name}</span>
              </button>
            ))}
          </div>
        ) : <span className="flex-1 text-xs text-slate-400">Нет сохранённых сцен</span>}
        <button className="game-btn shrink-0" aria-pressed={speech} aria-label="Приглушить музыку для речи"
          onClick={() => setSpeech(!speech)}>
          <Mic size={16} /> Речь
        </button>
        {playing && <button className="game-btn shrink-0 w-11" aria-label="Остановить музыку" onClick={onStop}>
          <Square size={14} className="fill-current" />
        </button>}
      </div>
    </section>
  );
}
