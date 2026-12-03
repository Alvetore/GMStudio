import React from 'react';
import { Music, Square } from 'lucide-react';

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
