import React, { useState } from 'react';
import { Encounter } from '../../types/combat';
import { EncounterDragSource } from '../../utils/encounterBuilder';
import { getCreatureTypeMeta } from '../../utils/creatureType';
import {
  ChevronDown,
  ChevronUp,
  Heart,
  Minus,
  Plus,
  Scroll,
  Shield,
  Sparkles,
  Swords,
  X,
  Zap,
} from 'lucide-react';

export interface ActiveCardDrag {
  source: EncounterDragSource;
  x: number;
  y: number;
  tiltX: number;
  tiltY: number;
  rotateZ: number;
  isOverDropZone: boolean;
}

export interface DropImpactFx {
  id: string;
  x: number;
  y: number;
}

const SPARK_VECTORS = [
  { x: '-52px', y: '-34px' },
  { x: '-22px', y: '-58px' },
  { x: '24px', y: '-56px' },
  { x: '54px', y: '-30px' },
  { x: '58px', y: '18px' },
  { x: '26px', y: '44px' },
  { x: '-28px', y: '42px' },
  { x: '-56px', y: '14px' },
];

export const DropImpactBurst: React.FC<{ impacts: DropImpactFx[] }> = ({ impacts }) => {
  if (impacts.length === 0) return null;

  return (
    <div className="fixed inset-0 pointer-events-none z-[80] overflow-hidden" aria-hidden="true">
      {impacts.map((impact) => (
        <div
          key={impact.id}
          style={{ left: `${impact.x}px`, top: `${impact.y}px` }}
          className="fixed"
        >
          {/* Expanding golden shockwave ring */}
          <div className="hs-impact-ring w-20 h-20 rounded-full border-2 border-amber-300 bg-amber-400/20 shadow-[0_0_28px_rgba(251,191,36,0.9)]" />
          {/* Radiating golden sparks */}
          {SPARK_VECTORS.map((vec, idx) => (
            <span
              key={idx}
              style={
                {
                  '--spark-x': vec.x,
                  '--spark-y': vec.y,
                } as React.CSSProperties
              }
              className="hs-spark absolute top-0 left-0 w-2 h-2 rounded-full bg-amber-300 shadow-[0_0_10px_rgba(251,191,36,0.95)]"
            />
          ))}
        </div>
      ))}
    </div>
  );
};

export const HearthstoneDragCard: React.FC<{ drag: ActiveCardDrag | null }> = ({ drag }) => {
  if (!drag) return null;

  const { source, x, y, tiltX, tiltY, rotateZ, isOverDropZone } = drag;
  const creature = source.creature;
  const name = creature.name;
  const cr = creature.cr;
  const maxHp = creature.maxHp;
  const armorClass = creature.armorClass;
  const initMod = creature.initiativeModifier;
  const initText = initMod >= 0 ? `+${initMod}` : `${initMod}`;
  const subtitle =
    source.kind === 'catalog'
      ? `${source.creature.size} ${source.creature.category}`
      : getCreatureTypeMeta(source.creature.type).combatLabel;

  const scale = isOverDropZone ? 1.09 : 1.03;

  return (
    <div
      aria-hidden="true"
      className="fixed top-0 left-0 pointer-events-none z-[75] will-change-transform"
      style={{
        transform: `translate3d(${x}px, ${y}px, 0) translate(-50%, -58%)`,
      }}
    >
      <div
        className={`relative w-44 sm:w-48 rounded-2xl border-2 p-3 overflow-hidden transition-[box-shadow,border-color] duration-150 ${
          isOverDropZone
            ? 'border-amber-300 bg-gradient-to-b from-amber-950/95 via-slate-900/95 to-slate-950/95 shadow-[0_0_40px_rgba(251,191,36,0.85),0_26px_44px_rgba(0,0,0,0.7)]'
            : 'border-amber-500/80 bg-gradient-to-b from-slate-800/95 via-slate-900/95 to-slate-950/95 shadow-[0_0_24px_rgba(245,158,11,0.45),0_22px_40px_rgba(0,0,0,0.65)]'
        }`}
        style={{
          transform: `perspective(900px) rotateX(${tiltX}deg) rotateY(${tiltY}deg) rotateZ(${rotateZ}deg) scale(${scale})`,
          transition: 'transform 70ms linear',
        }}
      >
        {/* Arcane Shimmer Sweep */}
        <div
          className={`pointer-events-none absolute inset-y-0 -left-10 w-16 bg-gradient-to-r from-transparent via-amber-200/25 to-transparent ${
            isOverDropZone ? 'hs-card-shimmer' : 'opacity-40'
          }`}
        />

        {/* Top Gem: CR (like Hearthstone Mana Crystal) */}
        <div className="flex items-center justify-between gap-2 mb-2 relative z-10">
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-500 text-slate-950 font-black text-[11px] shadow-md">
            <Sparkles className="w-3 h-3" />
            {cr ? `CR ${cr}` : 'NPC'}
          </span>
          <span className="text-[10px] font-bold text-amber-300/90 flex items-center gap-0.5">
            <Zap className="w-3 h-3" />
            {initText}
          </span>
        </div>

        {/* Center Portrait Crest & Name */}
        <div className="relative z-10 rounded-xl bg-slate-950/80 border border-amber-500/30 px-2.5 py-3 text-center mb-2.5">
          <div className="text-xs sm:text-sm font-bold text-white font-rpg leading-snug line-clamp-2">
            {name}
          </div>
          <div className="text-[10px] text-slate-400 mt-0.5 truncate">{subtitle}</div>
        </div>

        {/* Bottom Gems: HP (left) & AC (right) */}
        <div className="relative z-10 flex items-center justify-between">
          <div className="flex items-center gap-1 px-2 py-0.5 rounded-full bg-rose-600 text-white text-xs font-extrabold shadow">
            <Heart className="w-3 h-3 fill-current" />
            {maxHp}
          </div>
          <div className="flex items-center gap-1 px-2 py-0.5 rounded-full bg-blue-600 text-white text-xs font-extrabold shadow">
            <Shield className="w-3 h-3" />
            {armorClass}
          </div>
        </div>
      </div>

      {/* Drop Prompt Pill */}
      {isOverDropZone && (
        <div className="mt-2 flex justify-center">
          <span className="px-2.5 py-0.5 rounded-full bg-amber-400 text-slate-950 text-[10px] font-extrabold uppercase tracking-wider shadow-lg">
            Отпустите на поле
          </span>
        </div>
      )}
    </div>
  );
};

interface EncounterDropDockProps {
  dropZoneRef: React.RefObject<HTMLDivElement | null>;
  encounters: Encounter[];
  selectedEncounterId: string;
  onSelectEncounter: (id: string) => void;
  onCreateEncounter: (title: string) => void;
  onUpdateMonsterCount: (monsterId: string, delta: number) => void;
  onStartCombat?: (encounter: Encounter) => void;
  onNavigateToEncounters?: () => void;
  isExpanded: boolean;
  onToggleExpanded: () => void;
  activeDrag: ActiveCardDrag | null;
  slammedMonster: { id: string; seq: number } | null;
}

export const EncounterDropDock: React.FC<EncounterDropDockProps> = ({
  dropZoneRef,
  encounters,
  selectedEncounterId,
  onSelectEncounter,
  onCreateEncounter,
  onUpdateMonsterCount,
  onStartCombat,
  onNavigateToEncounters,
  isExpanded,
  onToggleExpanded,
  activeDrag,
  slammedMonster,
}) => {
  const [isCreatingNew, setIsCreatingNew] = useState(false);
  const [newTitle, setNewTitle] = useState('');

  const selectedEncounter =
    encounters.find((enc) => enc.id === selectedEncounterId) ?? encounters[0] ?? null;

  const isDragging = Boolean(activeDrag);
  const isOver = Boolean(activeDrag?.isOverDropZone);
  const showBoard = isExpanded || isDragging;
  const totalCount = selectedEncounter
    ? selectedEncounter.monsters.reduce((acc, m) => acc + m.count, 0)
    : 0;

  const handleCreateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onCreateEncounter(newTitle.trim() || `Энкаунтер #${encounters.length + 1}`);
    setNewTitle('');
    setIsCreatingNew(false);
  };

  return (
    <div className="fixed bottom-[calc(7.25rem+env(safe-area-inset-bottom))] sm:bottom-[calc(3.75rem+env(safe-area-inset-bottom))] md:bottom-0 inset-x-0 z-40 pointer-events-none px-2 sm:px-4 pb-1 md:pb-[max(0.5rem,env(safe-area-inset-bottom))]">
      <div className="max-w-6xl mx-auto flex justify-center">
        {!showBoard ? (
          /* Compact Collapsed Pill at Bottom */
          <div
            ref={dropZoneRef}
            className="pointer-events-auto bg-slate-900/95 backdrop-blur-md border border-amber-500/40 hover:border-amber-400 rounded-2xl shadow-2xl px-3.5 py-2 flex items-center gap-2.5 sm:gap-3 transition-all duration-200"
          >
            <button
              type="button"
              onClick={onToggleExpanded}
              className="flex items-center gap-2 text-left group"
              aria-label="Открыть конструктор энкаунтера"
            >
              <span className="w-7 h-7 rounded-xl bg-amber-500/20 text-amber-400 flex items-center justify-center shrink-0">
                <Scroll className="w-4 h-4" />
              </span>
              <div className="min-w-0">
                <div className="text-xs font-bold text-white flex items-center gap-1.5">
                  <span className="truncate max-w-[160px] sm:max-w-[260px]">
                    {selectedEncounter ? selectedEncounter.title : 'Новый энкаунтер'}
                  </span>
                  <span className="px-1.5 py-0.2 rounded-full bg-amber-500/20 text-amber-300 text-[10px] font-extrabold">
                    {totalCount}
                  </span>
                </div>
                <div className="text-[10px] text-slate-400 hidden sm:block">
                  Перетащите карточку монстра сюда, как карту на поле
                </div>
              </div>
              <ChevronUp className="w-4 h-4 text-amber-400 group-hover:-translate-y-0.5 transition shrink-0" />
            </button>
          </div>
        ) : (
          /* Expanded Hearthstone-style Encounter Tabletop Board */
          <div
            ref={dropZoneRef}
            data-testid="encounter-drop-dock"
            className={`pointer-events-auto w-full rounded-2xl border-2 backdrop-blur-xl transition-all duration-200 overflow-hidden ${
              isOver
                ? 'hs-dropzone-active border-amber-300 bg-gradient-to-t from-amber-950/90 via-slate-900/95 to-slate-900/95'
                : isDragging
                ? 'border-amber-500/75 bg-gradient-to-t from-slate-950/95 via-slate-900/95 to-slate-900/95 shadow-[0_0_28px_rgba(245,158,11,0.28),0_20px_50px_rgba(0,0,0,0.7)]'
                : 'border-slate-700/90 bg-slate-900/95 shadow-2xl'
            }`}
          >
            {/* Board Top Bar */}
            <div className="px-3 sm:px-4 py-2.5 border-b border-slate-800/90 flex flex-wrap items-center justify-between gap-2 bg-slate-950/60">
              <div className="flex items-center gap-2 min-w-0 flex-1">
                <span
                  className={`w-7 h-7 rounded-xl flex items-center justify-center shrink-0 transition ${
                    isOver
                      ? 'bg-amber-400 text-slate-950 scale-110'
                      : 'bg-amber-500/20 text-amber-400'
                  }`}
                >
                  <Scroll className="w-4 h-4" />
                </span>

                {isCreatingNew ? (
                  <form onSubmit={handleCreateSubmit} className="flex items-center gap-1.5 flex-1 max-w-sm">
                    <input
                      type="text"
                      value={newTitle}
                      onChange={(e) => setNewTitle(e.target.value)}
                      placeholder="Название нового энкаунтера..."
                      autoFocus
                      className="flex-1 min-w-0 bg-slate-900 border border-amber-500/60 rounded-lg px-2.5 py-1 text-xs text-white focus:outline-none"
                    />
                    <button
                      type="submit"
                      className="px-2.5 py-1 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold rounded-lg text-xs transition shrink-0"
                    >
                      Создать
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setIsCreatingNew(false);
                        setNewTitle('');
                      }}
                      aria-label="Отменить создание"
                      className="p-1 text-slate-400 hover:text-white rounded-lg"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </form>
                ) : (
                  <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
                    <select
                      aria-label="Целевой энкаунтер"
                      value={selectedEncounter?.id || ''}
                      onChange={(e) => onSelectEncounter(e.target.value)}
                      className="bg-slate-900 border border-slate-700 hover:border-amber-500/50 rounded-lg px-2.5 py-1 text-xs font-bold text-white max-w-[200px] sm:max-w-[260px] focus:outline-none focus:border-amber-500 cursor-pointer"
                    >
                      {encounters.length === 0 && <option value="">Нет энкаунтеров</option>}
                      {encounters.map((enc) => (
                        <option key={enc.id} value={enc.id}>
                          {enc.title} ({enc.monsters.reduce((acc, m) => acc + m.count, 0)})
                        </option>
                      ))}
                    </select>

                    <button
                      type="button"
                      onClick={() => setIsCreatingNew(true)}
                      className="px-2 py-1 bg-slate-800 hover:bg-slate-700 text-amber-300 border border-slate-700 rounded-lg text-[11px] font-semibold transition flex items-center gap-1 shrink-0"
                      title="Создать новый энкаунтер"
                    >
                      <Plus className="w-3 h-3" />
                      <span className="hidden sm:inline">Новый</span>
                    </button>

                    {isOver && (
                      <span className="px-2 py-0.5 rounded-full bg-amber-400/20 border border-amber-400/60 text-amber-200 text-[11px] font-bold animate-pulse">
                        ✨ Отпустите, чтобы добавить на поле!
                      </span>
                    )}
                  </div>
                )}
              </div>

              {/* Right Board Actions */}
              <div className="flex items-center gap-1.5 shrink-0">
                {selectedEncounter && totalCount > 0 && onStartCombat && (
                  <button
                    type="button"
                    onClick={() => onStartCombat(selectedEncounter)}
                    className="px-2.5 py-1 bg-amber-500 hover:bg-amber-400 text-slate-950 font-extrabold rounded-lg text-xs transition flex items-center gap-1 shadow"
                    title="Запустить этот энкаунтер в трекере боя"
                  >
                    <Swords className="w-3.5 h-3.5" />
                    <span>В бой</span>
                  </button>
                )}

                {onNavigateToEncounters && (
                  <button
                    type="button"
                    onClick={onNavigateToEncounters}
                    className="px-2.5 py-1 bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 rounded-lg text-xs font-semibold transition hidden sm:inline-flex items-center gap-1"
                    title="Перейти к разделу энкаунтеров"
                  >
                    Сцены
                  </button>
                )}

                <button
                  type="button"
                  onClick={onToggleExpanded}
                  aria-label="Свернуть панель энкаунтера"
                  title="Свернуть панель"
                  className="p-1.5 text-slate-400 hover:text-white bg-slate-800/80 hover:bg-slate-700 rounded-lg transition"
                >
                  <ChevronDown className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Tabletop Drop Surface with Minion Cards */}
            <div className="p-2.5 sm:p-3.5">
              {selectedEncounter && selectedEncounter.monsters.length > 0 ? (
                <div className="flex items-stretch gap-2 overflow-x-auto pb-1">
                  {selectedEncounter.monsters.map((monster) => {
                    const isSlammed = slammedMonster?.id === monster.id;
                    return (
                      <div
                        key={isSlammed ? `${monster.id}-${slammedMonster.seq}` : monster.id}
                        className={`shrink-0 w-40 sm:w-44 rounded-xl border bg-slate-950/90 p-2.5 flex flex-col justify-between gap-2 transition ${
                          isSlammed
                            ? 'hs-card-slam border-amber-400'
                            : 'border-slate-800 hover:border-slate-700'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-1.5">
                          <div className="min-w-0">
                            <div className="flex items-center gap-1 mb-0.5">
                              {monster.cr && (
                                <span className="px-1.5 py-0.2 rounded bg-amber-500/15 text-amber-300 border border-amber-500/30 text-[9px] font-bold">
                                  CR {monster.cr}
                                </span>
                              )}
                              <span className="text-[10px] text-rose-400 font-bold flex items-center gap-0.5">
                                <Heart className="w-2.5 h-2.5" />
                                {monster.maxHp}
                              </span>
                              <span className="text-[10px] text-blue-400 font-bold flex items-center gap-0.5">
                                <Shield className="w-2.5 h-2.5" />
                                {monster.armorClass}
                              </span>
                            </div>
                            <div
                              className="text-xs font-bold text-white truncate"
                              title={monster.name}
                            >
                              {monster.name}
                            </div>
                          </div>

                          <span className="px-1.5 py-0.5 rounded-md bg-amber-500 text-slate-950 font-black text-[11px] shrink-0">
                            ×{monster.count}
                          </span>
                        </div>

                        {/* Quick Count Controls */}
                        <div className="flex items-center justify-between gap-1 pt-1 border-t border-slate-800/80">
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => onUpdateMonsterCount(monster.id, -1)}
                              aria-label={`Уменьшить количество: ${monster.name}`}
                              className="w-6 h-6 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-200 flex items-center justify-center transition"
                            >
                              <Minus className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onUpdateMonsterCount(monster.id, 1)}
                              aria-label={`Увеличить количество: ${monster.name}`}
                              className="w-6 h-6 rounded-md bg-slate-800 hover:bg-slate-700 text-amber-300 flex items-center justify-center transition"
                            >
                              <Plus className="w-3 h-3" />
                            </button>
                          </div>

                          <button
                            type="button"
                            onClick={() => onUpdateMonsterCount(monster.id, -monster.count)}
                            aria-label={`Убрать из энкаунтера: ${monster.name}`}
                            title="Убрать из энкаунтера"
                            className="p-1 text-slate-500 hover:text-red-400 rounded-md transition"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}

                  {/* Target Ghost Slot while Dragging */}
                  {activeDrag && (
                    <div
                      className={`shrink-0 w-40 sm:w-44 rounded-xl border-2 border-dashed p-2.5 flex flex-col items-center justify-center text-center transition ${
                        isOver
                          ? 'border-amber-300 bg-amber-500/15 text-amber-200 scale-[1.02]'
                          : 'border-slate-700 bg-slate-950/40 text-slate-500'
                      }`}
                    >
                      <Sparkles className="w-4 h-4 mb-1" />
                      <span className="text-[11px] font-bold truncate max-w-full">
                        + {activeDrag.source.creature.name}
                      </span>
                    </div>
                  )}
                </div>
              ) : (
                <div
                  className={`py-4 px-4 rounded-xl border-2 border-dashed text-center transition ${
                    isOver
                      ? 'border-amber-300 bg-amber-500/15 text-amber-100'
                      : 'border-slate-800 bg-slate-950/40 text-slate-400'
                  }`}
                >
                  <div className="text-xs font-bold flex items-center justify-center gap-1.5">
                    <Sparkles className="w-4 h-4 text-amber-400" />
                    {isOver
                      ? `Отпустите «${activeDrag?.source.creature.name}», чтобы добавить на поле!`
                      : 'Перетащите карточку существа из бестиария прямо сюда'}
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5">
                    Повторное перетаскивание того же монстра увеличит его количество (×2, ×3…)
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
