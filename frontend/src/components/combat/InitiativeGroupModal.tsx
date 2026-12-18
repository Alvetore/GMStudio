import React, { useEffect, useMemo, useState } from 'react';
import { Combatant } from '../../types/combat';
import { getCreatureTypeMeta } from '../../utils/creatureType';
import { useDialogAccessibility } from '../../utils/useDialogAccessibility';
import {
  ChevronDown,
  ChevronUp,
  Link2,
  Plus,
  Sparkles,
  Unlink,
  Users,
  X,
} from 'lucide-react';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  combatant: Combatant | null;
  combatants: Combatant[];
  onMergeIntoGroup: (anchorId: string, memberIds: string[]) => void;
  onRemoveFromGroup: (combatantId: string) => void;
  onDisbandGroup: (groupId: string) => void;
  onMoveMember?: (combatantId: string, direction: 'up' | 'down') => void;
  onAddSummon?: (targetCombatant: Combatant) => void;
}

function getBaseCreatureName(name: string): string {
  return name.trim().replace(/\s+\d+$/, '').trim();
}

export const InitiativeGroupModal: React.FC<Props> = ({
  isOpen,
  onClose,
  combatant,
  combatants,
  onMergeIntoGroup,
  onRemoveFromGroup,
  onDisbandGroup,
  onMoveMember,
  onAddSummon,
}) => {
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  useEffect(() => {
    if (isOpen) {
      setSelectedIds([]);
    }
  }, [isOpen, combatant?.id]);

  const dialogRef = useDialogAccessibility(isOpen, onClose);

  const liveCombatant = useMemo(
    () => (combatant ? combatants.find((c) => c.id === combatant.id) ?? combatant : null),
    [combatant, combatants]
  );

  const currentGroupMembers = useMemo(() => {
    if (!liveCombatant?.initiativeGroupId) return [];
    return combatants.filter((c) => c.initiativeGroupId === liveCombatant.initiativeGroupId);
  }, [combatants, liveCombatant]);

  const sameKindPeers = useMemo(() => {
    if (!liveCombatant || liveCombatant.type === 'player') return [];
    const baseName = getBaseCreatureName(liveCombatant.name).toLowerCase();
    return combatants.filter((other) => {
      if (other.id === liveCombatant.id) return false;
      if (other.type === 'player') return false;
      if (
        liveCombatant.initiativeGroupId &&
        other.initiativeGroupId === liveCombatant.initiativeGroupId
      ) {
        return false;
      }
      if (liveCombatant.templateId && other.templateId === liveCombatant.templateId) {
        return true;
      }
      return Boolean(baseName) && getBaseCreatureName(other.name).toLowerCase() === baseName;
    });
  }, [combatants, liveCombatant]);

  const candidateCombatants = useMemo(() => {
    if (!liveCombatant) return [];
    return combatants.filter((other) => {
      if (other.id === liveCombatant.id) return false;
      if (
        liveCombatant.initiativeGroupId &&
        other.initiativeGroupId === liveCombatant.initiativeGroupId
      ) {
        return false;
      }
      return true;
    });
  }, [combatants, liveCombatant]);

  if (!isOpen || !liveCombatant) return null;

  const isInGroup = Boolean(liveCombatant.initiativeGroupId && currentGroupMembers.length >= 2);
  const groupHasPlayer = currentGroupMembers.some((member) => member.type === 'player');
  const isGroupLocked = currentGroupMembers.some((member) => member.groupOrderLocked);
  const baseName = getBaseCreatureName(liveCombatant.name);

  const toggleSelection = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleConfirmMerge = () => {
    if (selectedIds.length === 0) return;
    onMergeIntoGroup(liveCombatant.id, selectedIds);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/80 backdrop-blur-sm animate-in fade-in duration-150 overflow-y-auto">
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label={`Группа инициативы: ${liveCombatant.name}`}
        tabIndex={-1}
        className="bg-slate-900 border border-slate-700/80 rounded-2xl w-full max-w-md shadow-2xl overflow-hidden my-auto focus:outline-none"
      >
        {/* Header */}
        <div className="flex items-center justify-between px-4 sm:px-5 py-3.5 border-b border-slate-800 bg-slate-900/90">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-cyan-500/20 text-cyan-300 flex items-center justify-center shrink-0">
              <Link2 className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm sm:text-base font-bold text-white font-rpg truncate">
                Группа инициативы
              </h3>
              <p className="text-xs text-slate-400 truncate">
                {liveCombatant.name} • Иниц. {liveCombatant.initiative}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Закрыть"
            className="text-slate-400 hover:text-white p-1 rounded-lg hover:bg-slate-800 transition shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-4 sm:p-5 space-y-4 max-h-[75vh] overflow-y-auto">
          <p className="text-xs text-slate-400 leading-relaxed">
            Участники в одной группе делят общую инициативу и держатся вместе при сортировке.
            Персонаж игрока по умолчанию всегда ходит первым в группе, пока вы сами не поменяете
            порядок стрелками.
          </p>

          {/* Quick Summon Button */}
          {onAddSummon && (liveCombatant.type === 'player' || groupHasPlayer) && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onAddSummon(liveCombatant);
              }}
              className="w-full py-2.5 px-3 rounded-xl bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/40 text-cyan-200 text-xs font-bold transition flex items-center justify-center gap-1.5"
            >
              <Sparkles className="w-3.5 h-3.5" />
              + Добавить призыв / спутника в эту инициативу
            </button>
          )}

          {/* Quick Group Identical Monsters */}
          {sameKindPeers.length > 0 && (
            <button
              type="button"
              onClick={() => {
                onMergeIntoGroup(
                  liveCombatant.id,
                  sameKindPeers.map((peer) => peer.id)
                );
                onClose();
              }}
              className="w-full py-2.5 px-3 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-amber-200 text-xs font-bold transition flex items-center justify-center gap-1.5"
            >
              <Users className="w-3.5 h-3.5" />
              Объединить всех «{baseName}» ({sameKindPeers.length + 1})
            </button>
          )}

          {/* Current Group Members */}
          {isInGroup && liveCombatant.initiativeGroupId && (
            <div className="p-3 bg-slate-950/70 border border-slate-800 rounded-xl space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-cyan-300">
                  Состав группы ({currentGroupMembers.length})
                </span>
                <span className="text-[10px] text-slate-400">
                  {isGroupLocked
                    ? 'Порядок задан вручную'
                    : groupHasPlayer
                    ? 'Игрок ходит первым'
                    : 'Общая инициатива'}
                </span>
              </div>

              <div className="space-y-1.5">
                {currentGroupMembers.map((member, memberIdx) => {
                  const meta = getCreatureTypeMeta(member.type);
                  return (
                    <div
                      key={member.id}
                      className={`px-2.5 py-1.5 rounded-lg border flex items-center justify-between gap-2 text-xs ${
                        member.id === liveCombatant.id
                          ? 'bg-slate-900 border-cyan-500/50 text-white'
                          : 'bg-slate-900/60 border-slate-800 text-slate-200'
                      }`}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="text-[10px] font-mono text-slate-500 w-3.5">
                          {memberIdx + 1}.
                        </span>
                        <span
                          className={`px-1.5 py-0.2 rounded text-[9px] font-bold uppercase border shrink-0 ${meta.badgeCls}`}
                        >
                          {meta.combatLabel}
                        </span>
                        <span className="font-semibold truncate">{member.name}</span>
                      </div>

                      {onMoveMember && (
                        <div className="flex items-center gap-0.5 shrink-0">
                          <button
                            type="button"
                            disabled={memberIdx === 0}
                            onClick={() => onMoveMember(member.id, 'up')}
                            aria-label={`Поднять ${member.name} в группе`}
                            title="Выше в группе"
                            className="p-1 text-slate-400 hover:text-white disabled:opacity-25 rounded hover:bg-slate-800 transition"
                          >
                            <ChevronUp className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={memberIdx === currentGroupMembers.length - 1}
                            onClick={() => onMoveMember(member.id, 'down')}
                            aria-label={`Опустить ${member.name} в группе`}
                            title="Ниже в группе"
                            className="p-1 text-slate-400 hover:text-white disabled:opacity-25 rounded hover:bg-slate-800 transition"
                          >
                            <ChevronDown className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              <div className="grid grid-cols-2 gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    onRemoveFromGroup(liveCombatant.id);
                    onClose();
                  }}
                  className="py-1.5 px-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-semibold transition flex items-center justify-center gap-1"
                >
                  <Unlink className="w-3.5 h-3.5" />
                  Выйти из группы
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onDisbandGroup(liveCombatant.initiativeGroupId!);
                    onClose();
                  }}
                  className="py-1.5 px-2.5 rounded-lg bg-red-950/60 hover:bg-red-900/60 text-red-300 border border-red-800/60 text-xs font-semibold transition"
                >
                  Расформировать
                </button>
              </div>
            </div>
          )}

          {/* Select Combatants to Merge / Add */}
          {candidateCombatants.length > 0 ? (
            <div className="space-y-2">
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-300">
                {isInGroup ? 'Добавить в эту группу' : 'Объединить с участниками'}
              </label>
              <div className="space-y-1.5 max-h-52 overflow-y-auto pr-1">
                {candidateCombatants.map((candidate) => {
                  const checked = selectedIds.includes(candidate.id);
                  const meta = getCreatureTypeMeta(candidate.type);
                  return (
                    <label
                      key={candidate.id}
                      className={`flex items-center justify-between gap-2 p-2 rounded-xl border cursor-pointer transition text-xs ${
                        checked
                          ? 'bg-cyan-950/35 border-cyan-500/60 text-white'
                          : 'bg-slate-950/60 border-slate-800 text-slate-300 hover:border-slate-700'
                      }`}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleSelection(candidate.id)}
                          className="accent-cyan-400 rounded shrink-0"
                        />
                        <span
                          className={`px-1.5 py-0.2 rounded text-[9px] font-bold uppercase border shrink-0 ${meta.badgeCls}`}
                        >
                          {meta.combatLabel}
                        </span>
                        <span className="font-semibold truncate">{candidate.name}</span>
                        {candidate.initiativeGroupId && (
                          <span className="text-[10px] text-cyan-400 shrink-0">(в группе)</span>
                        )}
                      </div>
                      <span className="text-[11px] font-mono text-slate-400 shrink-0">
                        Иниц. {candidate.initiative}
                      </span>
                    </label>
                  );
                })}
              </div>
            </div>
          ) : (
            <div className="p-3 rounded-xl border border-dashed border-slate-800 text-center text-xs text-slate-500">
              Нет других участников для объединения.
            </div>
          )}

          {/* Footer */}
          <div className="pt-2 border-t border-slate-800 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 rounded-xl text-xs text-slate-400 hover:text-white transition"
            >
              Закрыть
            </button>
            {candidateCombatants.length > 0 && (
              <button
                type="button"
                disabled={selectedIds.length === 0}
                onClick={handleConfirmMerge}
                className="px-4 py-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 disabled:opacity-40 disabled:cursor-not-allowed text-slate-950 font-bold text-xs transition flex items-center gap-1.5"
              >
                <Plus className="w-3.5 h-3.5" />
                {isInGroup
                  ? `Добавить (${selectedIds.length})`
                  : `Объединить (${selectedIds.length + 1})`}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
