import React, { useState, useEffect, useRef } from 'react';
import {
  ActiveCombatState,
  Combatant,
  CombatLogEntry,
  Encounter,
  PartyMember,
  CreatureTemplate,
  Condition,
  DiceSystem,
} from '../../types/combat';
import { rollInitiativeForSystem } from '../../utils/dice';
import {
  attachNewCombatantsToGroup,
  createCombatantsFromEncounter,
  disbandInitiativeGroup,
  findNextTurn,
  getCombatantCr,
  isCombatantEligibleForTurn,
  isCombatantsSortedByInitiative,
  mergeCombatantsIntoGroup,
  removeCombatantFromGroup,
  setCombatantInitiative,
  sortCombatantsForPreparation,
  sortCombatantsPreservingTurn,
} from '../../utils/combatUtils';
import { getCreatureTypeMeta } from '../../utils/creatureType';
import {
  applyMoveOrder,
  applyNextTurn,
  applyPrevTurn,
  applyRemoveCombatant,
  applyToggleDelay,
  buildResetCombat,
  buildStartCombat,
  makeLogId,
} from '../../utils/turnEngine';
import { adjustHp } from '../../utils/combatHp';
import type { CombatHistoryControls } from '../../utils/useCombatHistory';
import { CombatGameView, HistoryButtons } from './CombatGameView';
import { NumericInput } from '../common/NumericInput';
import { CombatantStatblockModal, CombatantStatblockPanel } from './CombatantStatblockPanel';
import { ConditionPickerModal } from './ConditionPickerModal';
import { HpAdjustModal } from './HpAdjustModal';
import { AddCombatantModal } from './AddCombatantModal';
import { PartySelectionModal } from './PartySelectionModal';
import { EditCombatantModal } from './EditCombatantModal';
import { QuickLoadEncounterModal } from './QuickLoadEncounterModal';
import { InitiativeGroupModal } from './InitiativeGroupModal';
import {
  Play,
  RotateCcw,
  Plus,
  SkipForward,
  SkipBack,
  Heart,
  Shield,
  Zap,
  ChevronDown,
  ChevronUp,
  Scroll,
  Users,
  Dices,
  Trash2,
  Clock,
  Eye,
  EyeOff,
  Flame,
  FileText,
  Pencil,
  ArrowUpDown,
  Swords,
  BookOpen,
  Link2,
  Sparkles,
} from 'lucide-react';

interface Props {
  combatState: ActiveCombatState | null;
  onUpdateCombatState: (state: ActiveCombatState | null) => void;
  party: PartyMember[];
  templates: CreatureTemplate[];
  encounters: Encounter[];
  /** Rendered on its own line of the top bar: the "now playing" control. */
  soundtrack?: React.ReactNode;
  history?: CombatHistoryControls;
  gameMode?: boolean;
  onGameModeChange?: (active: boolean) => void;
  onOpenDice?: () => void;
}

function createInitialCombatState(): ActiveCombatState {
  return {
    isActive: false,
    round: 1,
    currentTurnIndex: 0,
    combatants: [],
    log: [],
    diceSystem: 'd20',
  };
}

// Keep only the identity. Rendering and hotkeys must agree when a target
// disappears, including edits arriving from another tab.
function useCombatantTarget(combatants: Combatant[]) {
  const [id, setId] = useState<string | null>(null);
  const target = id ? combatants.find((c) => c.id === id) ?? null : null;
  useEffect(() => {
    if (id !== null && !target) setId(null);
  }, [id, target]);
  return [target, (value: Combatant | null) => setId(value?.id ?? null)] as const;
}

export const CombatTrackerView: React.FC<Props> = ({
  combatState,
  onUpdateCombatState,
  party,
  templates,
  encounters,
  soundtrack, history, gameMode, onGameModeChange, onOpenDice,
}) => {
  const combatants = combatState?.combatants ?? [];
  // Modal states
  const [hpModalCombatant, setHpModalCombatant] = useCombatantTarget(combatants);
  const [conditionModalCombatant, setConditionModalCombatant] = useCombatantTarget(combatants);
  const [isAddCombatantOpen, setIsAddCombatantOpen] = useState(false);
  const [summonTargetCombatantId, setSummonTargetCombatantId] = useState<string | null>(null);
  const [groupModalCombatant, setGroupModalCombatant] = useCombatantTarget(combatants);
  const [isLoadEncounterOpen, setIsLoadEncounterOpen] = useState(false);
  const [isPartyModalOpen, setIsPartyModalOpen] = useState(false);
  const [editingCombatant, setEditingCombatant] = useCombatantTarget(combatants);

  // Inline initiative edit state
  const [inlineEditInitId, setInlineEditInitId] = useState<string | null>(null);
  const [inlineEditInitVal, setInlineEditInitVal] = useState<number>(0);

  // View preferences
  const [showDefeated, setShowDefeated] = useState(true);
  const [showLog, setShowLog] = useState(false);
  const [notesToggleOverrides, setNotesToggleOverrides] = useState<Record<string, boolean>>({});

  // Statblock inspector state
  const [inspectedCombatantId, setInspectedCombatantId] = useState<string | null>(null);
  const [panelPreference, setPanelPreference] = useState<boolean | null>(null);
  const [modalStatblockCombatant, setModalStatblockCombatant] = useCombatantTarget(combatants);

  // Follow the active combatant automatically when the turn moves or combat starts/resets.
  useEffect(() => {
    setInspectedCombatantId(null);
  }, [combatState?.currentTurnIndex, combatState?.round, combatState?.isActive]);

  const isAnyModalOpen = Boolean(
    hpModalCombatant ||
      conditionModalCombatant ||
      isAddCombatantOpen ||
      groupModalCombatant ||
      isLoadEncounterOpen ||
      isPartyModalOpen ||
      editingCombatant ||
      modalStatblockCombatant
  );

  const spaceStateRef = useRef({
    isActive: Boolean(combatState?.isActive),
    isModalOpen: isAnyModalOpen,
    onAdvanceTurn: () => {},
    history,
  });

  spaceStateRef.current.history = history;
  spaceStateRef.current.isActive = Boolean(combatState?.isActive);
  spaceStateRef.current.isModalOpen = isAnyModalOpen;
  spaceStateRef.current.onAdvanceTurn = () => {
    if (combatState) onUpdateCombatState(applyNextTurn(combatState));
  };

  // Mounted only on the combat tab. Leave native editing shortcuts alone.
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target) return;
      // Don't trigger if the user is typing or activating an interactive control.
      if (
        ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName) ||
        e.defaultPrevented || e.isComposing ||
        target.isContentEditable ||
        Boolean(target.closest?.('[role="dialog"]')) ||
        Boolean(document.querySelector('[role="dialog"]')) ||
        spaceStateRef.current.isModalOpen
      ) {
        return;
      }

      if ((e.ctrlKey || e.metaKey) && !e.altKey) {
        const key = e.code || e.key.toLowerCase();
        const isZ = key === 'KeyZ' || key === 'z';
        if (!isZ && key !== 'KeyY' && key !== 'y') return;
        const controls = spaceStateRef.current.history;
        const action = isZ && !e.shiftKey ? controls?.undo : controls?.redo;
        if (action) {
          e.preventDefault();
          if (!e.repeat) action();
        }
        return;
      }
      if (target.closest?.('button, a')) return;
      if (e.code === 'Space' && spaceStateRef.current.isActive) {
        e.preventDefault();
        spaceStateRef.current.onAdvanceTurn();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  // Add specific party members into combat
  const handleAddPartyMembers = (membersToAdd: PartyMember[]) => {
    if (membersToAdd.length === 0) return;
    const state = combatState ?? createInitialCombatState();
    const newCombatants: Combatant[] = [];

    membersToAdd.forEach((hero) => {
      const initiative =
        state.isActive && state.diceSystem !== 'manual'
          ? rollInitiativeForSystem(state.diceSystem, hero.initiativeModifier).total
          : hero.initiativeModifier;
      newCombatants.push({
        id: `hero-${hero.id}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        name: hero.name,
        type: 'player',
        initiative,
        initiativeModifier: hero.initiativeModifier,
        hp: {
          current: hero.currentHp,
          max: hero.maxHp,
          temp: 0,
        },
        armorClass: hero.armorClass,
        conditions: [],
        notes: hero.notes || '',
        isDefeated: hero.currentHp <= 0,
        isDelayed: false,
        sourcePartyMemberId: hero.id,
      });
    });

    const combinedCombatants = [...state.combatants, ...newCombatants];
    const { sortedCombatants, nextTurnIndex } = state.isActive
      ? sortCombatantsPreservingTurn(
          combinedCombatants,
          state.currentTurnIndex,
          state.isActive
        )
      : {
          sortedCombatants: sortCombatantsForPreparation(combinedCombatants, templates),
          nextTurnIndex: 0,
        };

    const heroNames = membersToAdd.map((m) => m.name).join(', ');
    const newLog = [
      {
        id: makeLogId('party'),
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        round: state.round,
        message:
          membersToAdd.length === 1
            ? `Герой ${heroNames} добавлен в бой`
            : `Герои (${heroNames}) добавлены в бой`,
        type: 'system' as const,
      },
      ...state.log,
    ];

    onUpdateCombatState({
      ...state,
      combatants: sortedCombatants,
      currentTurnIndex: nextTurnIndex,
      log: newLog,
    });
  };

  // Load pre-made encounter
  const handleLoadEncounter = (enc: Encounter) => {
    const state = combatState ?? createInitialCombatState();
    const newCombatants = createCombatantsFromEncounter(
      enc,
      templates,
      state.diceSystem,
      state.combatants,
      'enc-comb'
    );

    const combinedCombatants = [...state.combatants, ...newCombatants];
    const { sortedCombatants, nextTurnIndex } = state.isActive
      ? sortCombatantsPreservingTurn(
          combinedCombatants,
          state.currentTurnIndex,
          state.isActive
        )
      : {
          sortedCombatants: sortCombatantsForPreparation(combinedCombatants, templates),
          nextTurnIndex: 0,
        };

    const newLog = [
      {
        id: makeLogId('enc'),
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        round: state.round,
        message: `Загружен энкаунтер "${enc.title}" (${newCombatants.length} существ)`,
        type: 'system' as const,
      },
      ...state.log,
    ];

    onUpdateCombatState({
      ...state,
      encounterTitle: enc.title,
      encounterId: enc.id,
      combatants: sortedCombatants,
      currentTurnIndex: nextTurnIndex,
      log: newLog,
    });
    setIsLoadEncounterOpen(false);
  };

  // Roll initiative for all NPCs (respecting groups; skips groups led by a player)
  const handleRollInitiativeNpc = () => {
    if (!combatState || combatState.diceSystem === 'manual') return;
    const playerGroupIds = new Set(
      combatState.combatants
        .filter((c) => c.type === 'player' && c.initiativeGroupId)
        .map((c) => c.initiativeGroupId as string)
    );
    const rolledByGroup = new Map<string, number>();

    const updated = combatState.combatants.map((c) => {
      if (c.type === 'player') return c;
      if (c.initiativeGroupId && playerGroupIds.has(c.initiativeGroupId)) {
        return c;
      }
      if (c.initiativeGroupId) {
        if (!rolledByGroup.has(c.initiativeGroupId)) {
          const { total } = rollInitiativeForSystem(combatState.diceSystem, c.initiativeModifier);
          rolledByGroup.set(c.initiativeGroupId, total);
        }
        return { ...c, initiative: rolledByGroup.get(c.initiativeGroupId)! };
      }
      const { total } = rollInitiativeForSystem(combatState.diceSystem, c.initiativeModifier);
      return { ...c, initiative: total };
    });

    onUpdateCombatState({
      ...combatState,
      combatants: updated,
    });
  };

  // Roll initiative for ALL combatants (each group shares one roll)
  const handleRollInitiativeAll = () => {
    if (!combatState || combatState.diceSystem === 'manual') return;
    const rolledByGroup = new Map<string, number>();

    const updated = combatState.combatants.map((c) => {
      if (c.initiativeGroupId) {
        if (!rolledByGroup.has(c.initiativeGroupId)) {
          const groupMembers = combatState.combatants.filter(
            (member) => member.initiativeGroupId === c.initiativeGroupId
          );
          const lead =
            groupMembers.find((member) => member.type === 'player') ?? groupMembers[0] ?? c;
          const { total } = rollInitiativeForSystem(
            combatState.diceSystem,
            lead.initiativeModifier
          );
          rolledByGroup.set(c.initiativeGroupId, total);
        }
        return { ...c, initiative: rolledByGroup.get(c.initiativeGroupId)! };
      }
      const { total } = rollInitiativeForSystem(combatState.diceSystem, c.initiativeModifier);
      return { ...c, initiative: total };
    });

    onUpdateCombatState({
      ...combatState,
      combatants: updated,
    });
  };

  // Start Combat (sort by initiative descending)
  const handleStartCombat = () => {
    if (!combatState) return;
    onUpdateCombatState(buildStartCombat(combatState));
  };

  // Re-sort combatants by initiative descending, preserving active turn
  const handleSortByInitiative = () => {
    if (!combatState || combatState.combatants.length === 0) return;
    const { sortedCombatants, nextTurnIndex } = sortCombatantsPreservingTurn(
      combatState.combatants,
      combatState.currentTurnIndex,
      combatState.isActive
    );

    const activeName = sortedCombatants[nextTurnIndex]?.name;
    const newLog =
      combatState.isActive && activeName
        ? [
            {
              id: makeLogId('sort'),
              timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
              round: combatState.round,
              message: `Порядок инициативы пересортирован. Текущий ход: ${activeName}`,
              type: 'system' as const,
            },
            ...combatState.log,
          ]
        : combatState.log;

    onUpdateCombatState({
      ...combatState,
      combatants: sortedCombatants,
      currentTurnIndex: nextTurnIndex,
      log: newLog,
    });
  };

  const handleSaveCombatantEdit = (id: string, updates: Partial<Combatant>) => {
    if (!combatState) return;
    const oldC = combatState.combatants.find((c) => c.id === id);
    let updated = combatState.combatants.map((c) => (c.id === id ? { ...c, ...updates } : c));
    if (updates.initiative !== undefined) {
      updated = setCombatantInitiative(updated, id, updates.initiative);
    }

    const logEntries = [...combatState.log];
    if (oldC && updates.initiative !== undefined && oldC.initiative !== updates.initiative) {
      logEntries.unshift({
        id: makeLogId('init'),
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        round: combatState.round,
        message: `Инициатива "${updates.name || oldC.name}"${oldC.initiativeGroupId ? ' (группа)' : ''} изменена: ${oldC.initiative} ➔ ${updates.initiative}`,
        type: 'system',
      });
    }

    onUpdateCombatState({
      ...combatState,
      combatants: updated,
      log: logEntries,
    });
    setNotesToggleOverrides((previous) => {
      if (!(id in previous)) return previous;
      const next = { ...previous };
      delete next[id];
      return next;
    });
  };

  // Next Turn
  const handleNextTurn = () => {
    if (!combatState) return;
    onUpdateCombatState(applyNextTurn(combatState));
  };

  // Prev Turn
  const handlePrevTurn = () => {
    if (!combatState) return;
    onUpdateCombatState(applyPrevTurn(combatState));
  };

  // Reset Combat
  const handleResetCombat = () => {
    if (confirm('Сбросить текущий бой и вернуть порядок в режим подготовки?')) {
      if (combatState) {
        onUpdateCombatState(buildResetCombat(combatState));
      }
    }
  };

  // Clear all combatants
  const handleClearCombatants = () => {
    if (confirm('Очистить список участников боя?')) {
      setNotesToggleOverrides({});
      setHpModalCombatant(null);
      setConditionModalCombatant(null);
      setEditingCombatant(null);
      setModalStatblockCombatant(null);
      setGroupModalCombatant(null);
      setSummonTargetCombatantId(null);
      onUpdateCombatState(null);
    }
  };

  // Update specific combatant (syncs group initiative without auto-sorting)
  const handleUpdateCombatant = (
    id: string,
    updates: Partial<Combatant>,
    autoSort: boolean = false
  ) => {
    if (!combatState) return;
    let updated = combatState.combatants.map((c) => (c.id === id ? { ...c, ...updates } : c));
    if (updates.initiative !== undefined) {
      updated = setCombatantInitiative(updated, id, updates.initiative);
    }
    if (autoSort) {
      const { sortedCombatants, nextTurnIndex } = sortCombatantsPreservingTurn(
        updated,
        combatState.currentTurnIndex,
        combatState.isActive
      );
      onUpdateCombatState({
        ...combatState,
        combatants: sortedCombatants,
        currentTurnIndex: nextTurnIndex,
      });
    } else {
      onUpdateCombatState({ ...combatState, combatants: updated });
    }
  };

  // Initiative group management
  const handleMergeIntoGroup = (anchorId: string, memberIds: string[]) => {
    if (!combatState) return;
    const { combatants: nextCombatants, nextTurnIndex } = mergeCombatantsIntoGroup(
      combatState.combatants,
      anchorId,
      memberIds,
      combatState.currentTurnIndex,
      combatState.isActive
    );
    const anchor = combatState.combatants.find((c) => c.id === anchorId);
    onUpdateCombatState({
      ...combatState,
      combatants: nextCombatants,
      currentTurnIndex: nextTurnIndex,
      log: [
        {
          id: makeLogId('group'),
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          round: combatState.round,
          message: `Объединена группа инициативы (${anchor?.name || 'участники'})`,
          type: 'system',
        },
        ...combatState.log,
      ],
    });
  };

  const handleRemoveFromGroup = (combatantId: string) => {
    if (!combatState) return;
    onUpdateCombatState({
      ...combatState,
      combatants: removeCombatantFromGroup(combatState.combatants, combatantId),
    });
  };

  const handleDisbandGroup = (groupId: string) => {
    if (!combatState) return;
    onUpdateCombatState({
      ...combatState,
      combatants: disbandInitiativeGroup(combatState.combatants, groupId),
    });
  };

  const handleMoveGroupMemberById = (combatantId: string, direction: 'up' | 'down') => {
    if (!combatState) return;
    const idx = combatState.combatants.findIndex((c) => c.id === combatantId);
    if (idx === -1) return;
    onUpdateCombatState(applyMoveOrder(combatState, idx, direction));
  };

  const handleOpenSummonForCombatant = (target: Combatant) => {
    setSummonTargetCombatantId(target.id);
    setIsAddCombatantOpen(true);
  };

  // Remove combatant
  const handleRemoveCombatant = (id: string) => {
    if (!combatState) return;
    onUpdateCombatState(applyRemoveCombatant(combatState, id));
  };

  // Delay = move the combatant to the end of the current round. The badge
  // stays until their postponed turn actually starts.
  const handleToggleDelay = (combatantId: string) => {
    if (!combatState) return;
    onUpdateCombatState(applyToggleDelay(combatState, combatantId));
  };

  // Move combatant up/down
  const handleMoveOrder = (index: number, direction: 'up' | 'down') => {
    if (!combatState) return;
    onUpdateCombatState(applyMoveOrder(combatState, index, direction));
  };

  // Apply HP change from modal
  const handleApplyHpChange = (
    combatantId: string,
    newCurrentHp: number,
    newTempHp: number,
    logMsg: string,
    logType: CombatLogEntry['type'] = 'damage'
  ) => {
    if (!combatState) return;
    const updated = combatState.combatants.map((c) => {
      if (c.id === combatantId) {
        return {
          ...c,
          hp: {
            ...c.hp,
            current: newCurrentHp,
            temp: newTempHp,
          },
          isDefeated: newCurrentHp <= 0,
        };
      }
      return c;
    });

    const newLog = [
      {
        id: makeLogId('hp'),
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        round: combatState.round,
        message: logMsg,
        type: logType,
      },
      ...combatState.log,
    ];

    onUpdateCombatState({
      ...combatState,
      combatants: updated,
      log: newLog,
    });
  };

  const handleQuickInlineDamage = (combatant: Combatant, damage: number) => {
    const { current: newHp, temp: newTemp } = adjustHp(combatant.hp, -damage);
    handleApplyHpChange(
      combatant.id,
      newHp,
      newTemp,
      `${combatant.name} -${damage} HP. HP: ${newHp}/${combatant.hp.max}`,
      'damage'
    );
  };

  const handleQuickInlineHeal = (combatant: Combatant, heal: number) => {
    const { current: newHp } = adjustHp(combatant.hp, heal);
    handleApplyHpChange(
      combatant.id,
      newHp,
      combatant.hp.temp,
      `${combatant.name} +${heal} HP. HP: ${newHp}/${combatant.hp.max}`,
      'heal'
    );
  };

  // Add condition
  const handleAddCondition = (combatantId: string, condition: Condition) => {
    if (!combatState) return;
    const updated = combatState.combatants.map((c) => {
      if (c.id === combatantId) {
        return {
          ...c,
          conditions: [...c.conditions, condition],
        };
      }
      return c;
    });

    const cName = combatState.combatants.find((c) => c.id === combatantId)?.name;
    const durStr = condition.roundsRemaining ? ` (${condition.roundsRemaining} р.)` : '';
    const logMsg = `${cName} получил статус: "${condition.name}"${durStr}`;

    const newLog = [
      {
        id: makeLogId('cond'),
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        round: combatState.round,
        message: logMsg,
        type: 'condition' as const,
      },
      ...combatState.log,
    ];

    onUpdateCombatState({
      ...combatState,
      combatants: updated,
      log: newLog,
    });
  };

  // Remove condition
  const handleRemoveCondition = (combatantId: string, condId: string) => {
    if (!combatState) return;
    const updated = combatState.combatants.map((c) => {
      if (c.id === combatantId) {
        return {
          ...c,
          conditions: c.conditions.filter((cond) => cond.id !== condId),
        };
      }
      return c;
    });
    onUpdateCombatState({ ...combatState, combatants: updated });
  };

  const handleLogStatblockRoll = (message: string) => {
    if (!combatState) return;
    onUpdateCombatState({
      ...combatState,
      log: [
        {
          id: makeLogId('roll'),
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          round: combatState.round,
          message,
          type: 'roll',
        },
        ...combatState.log,
      ],
    });
  };

  const partyById = new Map(party.map((member) => [member.id, member]));
  const isOrderUnsorted =
    combatants.length > 1 && !isCombatantsSortedByInitiative(combatants);

  // Build visual metadata for initiative groups
  const GROUP_COLORS = ['#06b6d4', '#8b5cf6', '#10b981', '#f59e0b', '#ec4899', '#3b82f6'];
  const groupMetaById = new Map<
    string,
    { color: string; label: string; count: number; isLocked: boolean; hasPlayer: boolean }
  >();
  let monsterGroupCounter = 0;
  for (const item of combatants) {
    const gid = item.initiativeGroupId;
    if (!gid || groupMetaById.has(gid)) continue;
    const members = combatants.filter((m) => m.initiativeGroupId === gid);
    if (members.length < 2) continue;
    const leadPlayer = members.find((m) => m.type === 'player');
    const leadPartyMember = leadPlayer?.sourcePartyMemberId
      ? partyById.get(leadPlayer.sourcePartyMemberId)
      : undefined;
    const color =
      leadPartyMember?.color || GROUP_COLORS[monsterGroupCounter % GROUP_COLORS.length];
    if (!leadPlayer) monsterGroupCounter += 1;
    groupMetaById.set(gid, {
      color,
      label: leadPlayer ? `Группа: ${leadPlayer.name}` : `Группа ${monsterGroupCounter}`,
      count: members.length,
      isLocked: members.some((m) => m.groupOrderLocked),
      hasPlayer: Boolean(leadPlayer),
    });
  }

  const hasEligibleCombatant = combatants.some(isCombatantEligibleForTurn);
  const currentActive =
    combatState && combatState.isActive && combatants.length > 0
      ? combatants[combatState.currentTurnIndex]
      : null;
  const nextTurnInfo =
    combatState && combatState.isActive && combatants.length > 1
      ? findNextTurn(combatants, combatState.currentTurnIndex)
      : null;
  const nextOnDeckIndex = nextTurnInfo?.index ?? null;
  const nextOnDeck =
    nextOnDeckIndex !== null && nextOnDeckIndex !== combatState?.currentTurnIndex
      ? combatants[nextOnDeckIndex]
      : null;

  const inspectedCombatant =
    (inspectedCombatantId ? combatants.find((c) => c.id === inspectedCombatantId) : null) ??
    currentActive ??
    combatants[0] ??
    null;
  const inspectedTemplate = inspectedCombatant?.templateId
    ? templates.find((template) => template.id === inspectedCombatant.templateId)
    : undefined;
  const inspectedPartyMember = inspectedCombatant?.sourcePartyMemberId
    ? partyById.get(inspectedCombatant.sourcePartyMemberId)
    : undefined;
  const hasRichStatblockForInspected = Boolean(
    inspectedCombatant &&
      (inspectedCombatant.statblock ||
        inspectedTemplate?.statblock ||
        inspectedCombatant.catalogId ||
        (inspectedCombatant.sourceUrl && /\/bestiary\/[^/]+/i.test(inspectedCombatant.sourceUrl)) ||
        ((inspectedCombatant.type === 'player' || Boolean(inspectedPartyMember)) &&
          Boolean(
            inspectedPartyMember?.playerName ||
              inspectedPartyMember?.passivePerception !== undefined ||
              inspectedPartyMember?.notes ||
              inspectedCombatant.notes
          )))
  );
  const showDesktopInspector = Boolean(
    combatState?.isActive && inspectedCombatant && (panelPreference ?? hasRichStatblockForInspected)
  );
  const modalStatblockTemplate = modalStatblockCombatant?.templateId
    ? templates.find((template) => template.id === modalStatblockCombatant.templateId)
    : undefined;
  const modalStatblockPartyMember = modalStatblockCombatant?.sourcePartyMemberId
    ? partyById.get(modalStatblockCombatant.sourcePartyMemberId)
    : undefined;

  const openCombatantStatblock = (target: Combatant) => {
    const isDesktop =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(min-width: 1024px)').matches;
    if (isDesktop) {
      setInspectedCombatantId(target.id);
      setPanelPreference(true);
    } else {
      setModalStatblockCombatant(target);
    }
  };

  const inspector = showDesktopInspector && inspectedCombatant && (
    <aside className={gameMode ? 'hidden lg:block min-w-0 max-h-[100dvh] overflow-y-auto' : 'hidden lg:block lg:sticky lg:top-28 self-start min-w-0'}>
      <CombatantStatblockPanel
        combatant={inspectedCombatant}
        linkedTemplate={inspectedTemplate}
        linkedPartyMember={inspectedPartyMember}
        isActiveTurn={currentActive?.id === inspectedCombatant.id}
        onLogRoll={handleLogStatblockRoll}
        onAdjustHp={setHpModalCombatant}
        onAddCondition={setConditionModalCombatant}
        onClose={() => setPanelPreference(false)}
      />
    </aside>
  );
  const journal = combatState && showLog && (
    <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 shadow-xl space-y-2 mt-4 animate-in fade-in">
      <div className="flex items-center justify-between pb-2 border-b border-slate-800">
        <span className="text-xs font-bold text-white uppercase tracking-wider flex items-center gap-1.5">
          <Scroll className="w-4 h-4 text-amber-400" /> Журнал боевых событий
        </span>
        <button
          onClick={() =>
            combatState && onUpdateCombatState({ ...combatState, log: [] })
          }
          className="text-[11px] text-slate-500 hover:text-red-400"
        >
          Очистить журнал
        </button>
      </div>

      <div className="max-h-48 overflow-y-auto space-y-1 pr-1 font-mono text-xs">
        {combatState.log.length === 0 ? (
          <div className="text-slate-500 text-center py-4">Журнал пока пуст</div>
        ) : (
          combatState.log.map((entry) => (
            <div
              key={entry.id}
              className="p-1.5 rounded bg-slate-950/60 border border-slate-800/60 flex items-start gap-2"
            >
              <span className="text-slate-500 text-[10px] shrink-0 mt-0.5">
                [{entry.timestamp}]
              </span>
              <span
                className={
                  entry.type === 'round'
                    ? 'text-amber-400 font-bold'
                    : entry.type === 'damage'
                    ? 'text-red-300'
                    : entry.type === 'heal'
                    ? 'text-emerald-300'
                    : entry.type === 'condition'
                    ? 'text-purple-300'
                    : entry.type === 'roll'
                    ? 'text-cyan-300'
                    : 'text-slate-300'
                }
              >
                {entry.message}
              </span>
            </div>
          ))
        )}
      </div>
    </div>
  );

  return (
    <div className={gameMode ? '' : 'space-y-5'}>
      {gameMode && combatState?.isActive ? (
        <div className={inspector ? 'grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_400px] gap-4 items-start' : ''}>
          <CombatGameView
            state={combatState}
            history={history}
            soundtrack={soundtrack}
            journal={journal}
            onUpdate={onUpdateCombatState}
            onExit={() => onGameModeChange?.(false)}
            onNext={handleNextTurn}
            onDice={onOpenDice}
            onToggleLog={() => setShowLog(!showLog)}
            onHp={setHpModalCombatant}
            onCondition={setConditionModalCombatant}
            onRemoveCondition={handleRemoveCondition}
            onStatblock={openCombatantStatblock}
            onEdit={setEditingCombatant}
            onDelay={handleToggleDelay}
            onGroup={setGroupModalCombatant}
            onAdd={() => {
              setSummonTargetCombatantId(null);
              setIsAddCombatantOpen(true);
            }}
            onRemove={handleRemoveCombatant}
          />
          {inspector}
        </div>
      ) : (
      <>
      {/* Top Bar. Line 1 is laid out like every other tab (title, then
          actions); the soundtrack takes line 2 of the same card. Rows wrap
          whole buttons, so nothing is squeezed at narrow widths. */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 bg-slate-900/80 border border-slate-800 p-3 sm:px-4 rounded-2xl shadow-xl">
        {/* Keeps its natural width (title + status) and takes the whole line
            if the actions do not fit next to it, instead of being squeezed. */}
        <div className="mr-auto flex max-w-full shrink-0 flex-wrap items-center gap-x-3 gap-y-1">
          <h2 className="shrink-0 text-lg sm:text-xl font-bold text-white font-rpg tracking-wide">
            Трекер Инициативы
          </h2>
          <span
            className={`inline-flex h-6 shrink-0 items-center gap-1.5 rounded-full px-2.5 text-[10px] sm:text-xs font-bold uppercase tracking-wider ${
              combatState?.isActive
                ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40 animate-pulse'
                : 'bg-slate-800 text-slate-400 border border-slate-700'
            }`}
          >
            {combatState?.isActive ? (
              <Swords className="w-3.5 h-3.5" />
            ) : (
              <Shield className="w-3.5 h-3.5" />
            )}
            {combatState?.isActive ? 'ИДЁТ БОЙ' : 'ПОДГОТОВКА К БОЮ'}
          </span>
        </div>

        {/* Quick Top Actions */}
        <div className="ml-auto flex flex-wrap items-center gap-2">
          {combatState?.isActive && onGameModeChange && (
            <button onClick={() => onGameModeChange(true)} className="trk-btn border-amber-500/50 bg-amber-500/15 text-amber-300">
              <Swords size={16} /> Режим игры
            </button>
          )}
          {history && (history.undo || history.redo || combatState?.isActive) && <HistoryButtons history={history} />}
          <button
            onClick={() => setIsPartyModalOpen(true)}
            className="trk-btn border-slate-700 bg-slate-800 hover:bg-slate-700 text-slate-200"
            title="Выбрать персонажей партии для добавления в бой"
          >
            <Users className="w-3.5 h-3.5 text-blue-400" />
            <span>+ Партия</span>
            <span className="hidden sm:inline">({party.length})</span>
          </button>

          <button
            onClick={() => setIsLoadEncounterOpen(true)}
            className="trk-btn border-slate-700 bg-slate-800 hover:bg-slate-700 text-slate-200"
            title="Загрузить заготовленный энкаунтер"
          >
            <Scroll className="w-3.5 h-3.5 text-amber-400" />
            <span>+ Сцена</span>
          </button>

          <button
            onClick={() => {
              setSummonTargetCombatantId(null);
              setIsAddCombatantOpen(true);
            }}
            className="trk-btn border-slate-700 bg-slate-800 hover:bg-slate-700 text-slate-200"
            title="Добавить одиночного участника или подкрепление"
          >
            <Plus className="w-3.5 h-3.5 text-emerald-400" />
            <span className="sm:hidden">Участник</span>
            <span className="hidden sm:inline">+ Участник</span>
          </button>

          {/* Destructive: kept apart from the "add" actions by a divider */}
          {combatants.length > 0 && (
            <>
              <span className="h-6 w-px bg-slate-700/80" aria-hidden="true" />
              <button
                onClick={handleClearCombatants}
                title="Очистить список боя"
                aria-label="Очистить список боя"
                className="trk-btn border-transparent text-slate-500 hover:text-red-400 hover:bg-slate-800 hover:border-slate-700"
              >
                <Trash2 className="w-4 h-4" />
                <span className="sm:hidden">Очистить список боя</span>
              </button>
            </>
          )}
        </div>

        {/* Line 2: the loaded scene and what is playing under it */}
        {(soundtrack || combatState?.encounterTitle) && (
          <div className="flex basis-full flex-wrap items-center gap-x-4 gap-y-2">
            {combatState?.encounterTitle && (
              <span className="flex min-w-0 max-w-full items-center gap-1.5 text-xs font-medium text-slate-400">
                <Scroll className="h-3.5 w-3.5 shrink-0 text-amber-400" />
                <span className="truncate">{combatState.encounterTitle}</span>
              </span>
            )}
            {soundtrack}
          </div>
        )}
      </div>

      {/* Main Combat Stage */}
      {combatants.length === 0 ? (
        <div className="text-center py-12 sm:py-20 bg-slate-900/30 border border-dashed border-slate-800 rounded-2xl p-4 sm:p-8 space-y-4">
          <Flame className="w-10 h-10 sm:w-14 sm:h-14 text-amber-500/40 mx-auto" />
          <div>
            <h3 className="text-base sm:text-lg font-bold text-slate-200 font-rpg">Боевой стол пуст</h3>
            <p className="text-xs text-slate-400 max-w-md mx-auto mt-1">
              Начните бой: добавьте персонажей партии игроков, выберите заготовленный энкаунтер или введите участников вручную!
            </p>
          </div>
          <div className="flex flex-col sm:flex-row items-center justify-center gap-2.5 sm:gap-3 pt-2 w-full max-w-xs sm:max-w-none mx-auto">
            <button
              onClick={() => setIsPartyModalOpen(true)}
              className="w-full sm:w-auto px-4 py-2.5 bg-blue-600 hover:bg-blue-500 text-white font-bold rounded-xl text-xs transition flex items-center justify-center gap-1.5 shadow"
            >
              <Users className="w-4 h-4" /> Выбрать героев партии ({party.length})
            </button>
            <button
              onClick={() => setIsLoadEncounterOpen(true)}
              className="w-full sm:w-auto px-4 py-2.5 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold rounded-xl text-xs transition flex items-center justify-center gap-1.5 shadow"
            >
              <Scroll className="w-4 h-4" /> Выбрать энкаунтер
            </button>
          </div>
        </div>
      ) : !combatState?.isActive ? (
        /* PRE-COMBAT / INITIATIVE ROLLING PHASE */
        <div className="bg-slate-900/60 border border-slate-800 rounded-2xl p-3.5 sm:p-5 space-y-4 shadow-lg">
          {/* The controls stay one unbroken group: next to the heading when
              they fit, on their own line below it when they do not. */}
          <div className="flex flex-col sm:flex-wrap sm:flex-row sm:items-center justify-between gap-x-4 gap-y-3 border-b border-slate-800 pb-3 sm:pb-4">
            <div className="sm:min-w-0 sm:flex-1 sm:basis-64">
              <h3 className="text-sm sm:text-base font-bold text-white font-rpg">
                Фаза инициативы ({combatants.length} участников)
              </h3>
              <p className="text-xs text-slate-400 text-pretty">
                Бросьте инициативу или введите броски игроков, затем начните бой
              </p>
            </div>

            {/* Dice System selection & Auto-roll */}
            <div className="grid shrink-0 grid-cols-1 sm:flex sm:items-center sm:gap-2">
              <select
                value={combatState?.diceSystem || 'd20'}
                onChange={(e) =>
                  onUpdateCombatState({
                    ...(combatState ?? createInitialCombatState()),
                    diceSystem: e.target.value as DiceSystem,
                  })
                }
                className="h-9 w-full bg-slate-950 border border-slate-700 text-xs text-white rounded-lg px-2.5 sm:w-auto"
                title="Кубик инициативы"
              >
                <option value="d20">Кубик: 1d20 (D&D / PF)</option>
                <option value="d10">Кубик: 1d10 (WoD / Cyberpunk)</option>
                <option value="2d6">Кубик: 2d6 (PbtA / Traveller)</option>
                <option value="3d6">Кубик: 3d6 (GURPS)</option>
                <option value="manual">Ручной ввод</option>
              </select>

              <div className="grid grid-cols-2 sm:flex sm:items-center sm:gap-2">
                <button
                  onClick={handleRollInitiativeNpc}
                  disabled={combatState?.diceSystem === 'manual'}
                  className="trk-btn bg-slate-800 hover:bg-slate-700 disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-slate-800 text-amber-300 border-slate-700"
                  title={combatState?.diceSystem === 'manual' ? 'В ручном режиме инициатива вводится вручную' : 'Бросить инициативу для NPC'}
                >
                  <Dices className="w-3.5 h-3.5" /> Бросить NPC
                </button>

                <button
                  onClick={handleRollInitiativeAll}
                  disabled={combatState?.diceSystem === 'manual'}
                  className="trk-btn bg-slate-800 hover:bg-slate-700 disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-slate-800 text-slate-300 border-slate-700"
                  title={combatState?.diceSystem === 'manual' ? 'В ручном режиме инициатива вводится вручную' : 'Бросить инициативу всем участникам'}
                >
                  <Dices className="w-3.5 h-3.5" /> Бросить ВСЕМ
                </button>

                <button
                  onClick={handleSortByInitiative}
                  className={`trk-btn col-span-2 sm:col-span-1 ${
                    isOrderUnsorted
                      ? 'bg-amber-500/20 hover:bg-amber-500/30 text-amber-200 border-amber-500/60 shadow-sm shadow-amber-500/10'
                      : 'bg-slate-800 hover:bg-slate-700 text-slate-300 border-slate-700'
                  }`}
                  title="Упорядочить список по убыванию инициативы"
                >
                  <ArrowUpDown className="w-3.5 h-3.5 text-amber-400" /> Сортировать
                </button>
              </div>
            </div>
          </div>

          {/* Combatants Table for Initiative Entry */}
          <div className="space-y-2 max-h-[55vh] overflow-y-auto pr-1">
            {combatants.map((c, index) => {
              const groupMeta = c.initiativeGroupId ? groupMetaById.get(c.initiativeGroupId) : undefined;
              const effectiveCr = getCombatantCr(c, templates);
              const linkedParty = c.sourcePartyMemberId
                ? partyById.get(c.sourcePartyMemberId)
                : undefined;

              return (
                <div
                  key={c.id}
                  style={groupMeta ? { borderLeftColor: groupMeta.color, borderLeftWidth: '4px' } : undefined}
                  className={`px-2.5 py-3 sm:p-3 bg-slate-950/80 border rounded-xl flex items-center justify-between gap-2 sm:gap-3 hover:border-slate-700 transition ${
                    groupMeta ? 'border-cyan-800/60' : 'border-slate-800/90'
                  }`}
                >
                  <div className="flex items-center gap-2 sm:gap-3 flex-1 min-w-0">
                    {/* Compact Up/Down controls */}
                    <div className="flex flex-col items-center shrink-0">
                      <button
                        type="button"
                        onClick={() => handleMoveOrder(index, 'up')}
                        disabled={index === 0}
                        aria-label={`Поднять ${c.name}`}
                        title="Поднять выше"
                        className="text-slate-600 hover:text-slate-200 disabled:opacity-0 p-0.5"
                      >
                        <ChevronUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleMoveOrder(index, 'down')}
                        disabled={index === combatants.length - 1}
                        aria-label={`Опустить ${c.name}`}
                        title="Опустить ниже"
                        className="text-slate-600 hover:text-slate-200 disabled:opacity-0 p-0.5"
                      >
                        <ChevronDown className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    <span
                      className={`w-2.5 h-2.5 rounded-full shrink-0 ${getCreatureTypeMeta(c.type).dotCls}`}
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-sm font-bold text-white truncate">{c.name}</span>
                        {effectiveCr && (
                          <span className="px-1.5 py-0.2 rounded text-[10px] font-bold bg-amber-500/15 text-amber-300 border border-amber-500/30 shrink-0">
                            CR {effectiveCr}
                          </span>
                        )}
                        {groupMeta && (
                          <span className="inline-flex items-center gap-1 px-1.5 py-0.2 rounded text-[10px] font-semibold bg-cyan-500/15 text-cyan-300 border border-cyan-500/30 shrink-0">
                            <Link2 className="w-2.5 h-2.5" />
                            {groupMeta.label}
                          </span>
                        )}
                      </div>
                      {/* Wraps on phones instead of losing the modifier to an ellipsis */}
                      <div className="text-[11px] text-slate-400 sm:truncate">
                        HP: {c.hp.max} | КД: {c.armorClass} | Мод: {c.initiativeModifier >= 0 ? `+${c.initiativeModifier}` : c.initiativeModifier}
                        {linkedParty?.passivePerception !== undefined &&
                          String(linkedParty.passivePerception).trim() !== '' &&
                          ` | ПП: ${linkedParty.passivePerception}`}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
                    {c.type === 'player' && (
                      <button
                        type="button"
                        onClick={() => handleOpenSummonForCombatant(c)}
                        className="p-1.5 text-cyan-400/80 hover:text-cyan-300 hover:bg-cyan-950/50 rounded-lg transition"
                        title={`Добавить призыв в инициативу героя (${c.name})`}
                        aria-label={`Призыв для ${c.name}`}
                      >
                        <Sparkles className="w-3.5 h-3.5" />
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => setGroupModalCombatant(c)}
                      className={`p-1.5 rounded-lg transition ${
                        groupMeta
                          ? 'bg-cyan-500/20 text-cyan-300'
                          : 'text-slate-500 hover:text-cyan-300 hover:bg-slate-800'
                      }`}
                      title={groupMeta ? `${groupMeta.label} — настроить группу` : 'Объединить в группу инициативы'}
                      aria-label={`Группа инициативы: ${c.name}`}
                    >
                      <Link2 className="w-3.5 h-3.5" />
                    </button>

                    <div className="flex items-center gap-1 bg-slate-900 border border-slate-700 rounded-lg px-2 py-1">
                      <Zap className="w-3.5 h-3.5 text-amber-400" />
                      <span className="text-xs text-slate-400 font-semibold hidden sm:inline">Иниц:</span>
                      <NumericInput
                        value={c.initiative}
                        commitOnBlur
                        onChange={(nextInit) =>
                          handleUpdateCombatant(c.id, { initiative: nextInit }, false)
                        }
                        aria-label={`Инициатива ${c.name}`}
                        className="w-10 sm:w-12 bg-transparent text-center font-bold text-white text-sm focus:outline-none focus:text-amber-400"
                      />
                    </div>

                    <button
                      onClick={() => handleRemoveCombatant(c.id)}
                      className="p-1.5 text-slate-500 hover:text-red-400 rounded-lg transition"
                      title="Удалить"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Start Combat Button */}
          <div className="pt-3 border-t border-slate-800 flex items-center justify-end">
            <button
              onClick={handleStartCombat}
              disabled={!hasEligibleCombatant}
              title={hasEligibleCombatant ? undefined : 'Все участники повержены — некому начинать бой'}
              className="w-full sm:w-auto py-3 px-6 sm:px-8 bg-amber-500 hover:bg-amber-400 disabled:bg-slate-700 disabled:text-slate-400 disabled:shadow-none disabled:cursor-not-allowed text-slate-950 font-extrabold rounded-xl text-sm sm:text-base shadow-lg shadow-amber-500/25 transition flex items-center justify-center gap-2 transform active:scale-95"
            >
              <Play className="w-5 h-5 fill-current" />
              НАЧАТЬ БОЙ (РАУНД 1)
            </button>
          </div>
        </div>
      ) : (
        /* ACTIVE COMBAT PHASE */
        <div className="space-y-4">
          {/* Active Combat Dashboard Controls. Groups wrap as whole units
              (round+turns, "now up", tools), so "След. ход" never breaks. */}
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-3 sm:p-4 shadow-xl flex flex-col md:flex-row md:flex-wrap md:items-center justify-between gap-x-4 gap-y-3">
            {/* Round & Nav */}
            <div className="flex items-center gap-2 sm:gap-3 w-full md:w-auto md:shrink-0 justify-between md:justify-start">
              <div className="h-9 px-3 sm:px-4 bg-amber-500 text-slate-950 rounded-xl font-rpg font-extrabold text-sm sm:text-lg shadow-md flex items-center gap-1.5 sm:gap-2 shrink-0">
                <span className="text-xs sm:text-sm">РАУНД</span>
                <span className="text-lg sm:text-2xl">{combatState.round}</span>
              </div>

              <div className="flex items-center gap-1.5 flex-1 sm:flex-initial justify-end sm:justify-start">
                <button
                  onClick={handlePrevTurn}
                  title="Предыдущий ход"
                  aria-label="Предыдущий ход"
                  className="trk-btn-icon border-slate-700 bg-slate-800 hover:bg-slate-700 text-slate-200"
                >
                  <SkipBack className="w-4 h-4" />
                </button>
                <button
                  onClick={handleNextTurn}
                  title="Следующий ход (клавиша Пробел)"
                  className="trk-btn flex-1 border-transparent bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-extrabold text-sm shadow-lg shadow-emerald-500/20 sm:flex-none sm:px-5"
                >
                  <SkipForward className="w-4 h-4 shrink-0" />
                  <span>След. ход</span>
                  <span className="hidden sm:inline-block text-[10px] bg-slate-950/20 px-1.5 py-0.5 rounded font-mono">Space</span>
                </button>
              </div>
            </div>

            {/* Who's active & On Deck */}
            {currentActive && (
              <div className="px-3 sm:px-4 py-2 bg-slate-950 rounded-xl border border-slate-800 flex items-center justify-between sm:justify-start gap-3 text-xs w-full md:w-auto md:shrink-0">
                <div className="truncate">
                  <span className="text-amber-400 font-bold block text-[10px]">СЕЙЧАС ХОДИТ:</span>
                  <span className="text-white font-bold text-xs sm:text-sm truncate block">{currentActive.name}</span>
                </div>
                {nextOnDeck && (
                  <div className="border-l border-slate-800 pl-3 truncate text-right sm:text-left">
                    <span className="text-slate-500 font-semibold block text-[10px]">СЛЕДУЮЩИЙ:</span>
                    <span className="text-slate-300 font-medium truncate block">{nextOnDeck.name}</span>
                  </div>
                )}
              </div>
            )}

            {/* Additional Combat Bar Tools */}
            <div className="flex flex-wrap items-center justify-between md:ml-auto md:justify-end gap-1.5 sm:gap-2 w-full md:w-auto pt-1 md:pt-0 border-t md:border-t-0 border-slate-800">
              {inspectedCombatant && (
                <button
                  type="button"
                  onClick={() => {
                    const isDesktop =
                      typeof window !== 'undefined' &&
                      typeof window.matchMedia === 'function' &&
                      window.matchMedia('(min-width: 1024px)').matches;
                    if (isDesktop) {
                      setPanelPreference(!showDesktopInspector);
                    } else {
                      setModalStatblockCombatant(inspectedCombatant);
                    }
                  }}
                  className={`trk-btn ${
                    showDesktopInspector
                      ? 'border-amber-500/50 bg-amber-500/20 text-amber-300'
                      : 'border-slate-700 bg-slate-800 hover:bg-slate-700 text-slate-200'
                  }`}
                  title="Открыть или скрыть панель статблока текущего участника"
                >
                  <BookOpen className="w-3.5 h-3.5 text-amber-400" />
                  <span>Статблок</span>
                </button>
              )}

              <button
                onClick={() => setShowDefeated(!showDefeated)}
                className={`trk-btn flex-1 md:flex-initial ${
                  showDefeated
                    ? 'border-slate-700 bg-slate-800 text-slate-300'
                    : 'border-slate-800 bg-slate-950 text-slate-500'
                }`}
                title={showDefeated ? 'Скрыть поверженных' : 'Показать поверженных'}
              >
                {showDefeated ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                <span className="hidden min-[360px]:inline">Поверженные</span>
                <span className="min-[360px]:hidden">Поверж.</span>
              </button>

              <button
                onClick={() => setShowLog(!showLog)}
                className={`trk-btn ${
                  showLog
                    ? 'border-amber-500/50 bg-amber-500/20 text-amber-300'
                    : 'border-slate-700 bg-slate-800 text-slate-300'
                }`}
                title="Лог боя"
              >
                <Scroll className="w-3.5 h-3.5" />
                <span>Лог</span>
              </button>

              <button
                onClick={handleSortByInitiative}
                className={`trk-btn ${
                  isOrderUnsorted
                    ? 'border-amber-500/60 bg-amber-500/20 hover:bg-amber-500/30 text-amber-200 shadow-sm shadow-amber-500/10'
                    : 'border-slate-700 bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white'
                }`}
                title="Пересортировать всех участников по инициативе (текущий ход сохранится)"
              >
                <ArrowUpDown className="w-3.5 h-3.5 text-amber-400" />
                <span className="sm:hidden">Сорт.</span>
                <span className="hidden sm:inline">Сортировать</span>
              </button>

              <button
                onClick={handleResetCombat}
                title="Сбросить бой к фазе подготовки"
                aria-label="Сбросить бой к фазе подготовки"
                className="trk-btn-icon border-slate-700 bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-amber-400"
              >
                <RotateCcw className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Combatants List + Active Combatant Statblock Panel */}
          <div
            className={
              showDesktopInspector
                ? 'grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_400px] xl:grid-cols-[minmax(0,1fr)_440px] gap-4 items-start'
                : ''
            }
          >
          <div className="space-y-1.5 sm:space-y-2.5 min-w-0">
            {combatants.map((combatant, index) => {
              if (!showDefeated && combatant.isDefeated) return null;

              const isActive = index === combatState.currentTurnIndex;
              const isNext = nextOnDeckIndex !== null && index === nextOnDeckIndex;
              const isInspected = showDesktopInspector && inspectedCombatant?.id === combatant.id;
              const linkedTemplate = combatant.templateId
                ? templates.find((template) => template.id === combatant.templateId)
                : undefined;
              const linkedPartyMember = combatant.sourcePartyMemberId
                ? partyById.get(combatant.sourcePartyMemberId)
                : undefined;
              const groupMeta = combatant.initiativeGroupId
                ? groupMetaById.get(combatant.initiativeGroupId)
                : undefined;
              const hasStatblockData = Boolean(
                combatant.type === 'player' ||
                  linkedPartyMember ||
                  combatant.statblock ||
                  linkedTemplate?.statblock ||
                  combatant.actionsAndAttacks ||
                  combatant.sourceUrl
              );
              const notesOpen =
                notesToggleOverrides[combatant.id] ?? Boolean(combatant.notesVisibleByDefault);
              const hpPercent = Math.max(
                0,
                Math.min(100, (combatant.hp.current / combatant.hp.max) * 100)
              );

              const getHpColor = () => {
                if (combatant.isDefeated) return 'bg-slate-700';
                if (hpPercent > 50) return 'bg-emerald-500';
                if (hpPercent > 20) return 'bg-amber-500';
                return 'bg-red-500';
              };

              return (
                <div
                  key={combatant.id}
                  style={
                    groupMeta
                      ? { borderLeftColor: groupMeta.color, borderLeftWidth: '4px' }
                      : undefined
                  }
                  className={`relative rounded-2xl transition-all border ${
                    isActive
                      ? 'bg-slate-900 border-amber-500 ring-2 ring-amber-500/40 shadow-xl shadow-amber-500/10'
                      : isInspected
                      ? 'bg-slate-900/90 border-amber-500/50'
                      : combatant.isDefeated
                      ? 'bg-slate-950/60 border-slate-900 opacity-60'
                      : 'bg-slate-900/80 border-slate-800 hover:border-slate-700/80'
                  }`}
                >
                  {/* Current Turn Badge */}
                  {isActive && (
                    <div className="absolute -top-3 left-6 bg-amber-500 text-slate-950 px-2.5 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-widest shadow">
                      ХОДИТ СЕЙЧАС
                    </div>
                  )}

                  <div className="p-1.5 sm:p-4 flex flex-col md:flex-row md:items-center justify-between gap-1 sm:gap-3">
                    {/* Left: Initiative, Name, AC, Badges */}
                    <div className="flex items-center gap-2.5 sm:gap-3.5">
                      {/* Initiative Badge with Up/Down buttons. Each arrow keeps
                          a 24px click zone that grows outward (into the card
                          padding), never onto the initiative button between them. */}
                      <div className="flex flex-row sm:flex-col items-center shrink-0">
                        <button
                          onClick={() => handleMoveOrder(index, 'up')}
                          disabled={index === 0}
                          className="text-slate-600 hover:text-slate-300 disabled:opacity-0 flex h-6 w-6 items-center justify-center -ml-2.5 pl-2.5 sm:h-auto sm:w-auto sm:-mt-2.5 sm:pt-2.5 sm:-mx-[5px] sm:px-[5px]"
                          title="Поднять выше в порядке"
                          aria-label="Поднять выше в порядке"
                        >
                          <ChevronUp className="w-3.5 h-3.5" />
                        </button>
                        {inlineEditInitId === combatant.id ? (
                          <NumericInput
                            autoFocus
                            value={inlineEditInitVal}
                            onChange={setInlineEditInitVal}
                            onBlur={(e) => {
                              const parsed = parseInt(e.currentTarget.value, 10);
                              const nextInit = Number.isFinite(parsed) ? parsed : inlineEditInitVal;
                              handleSaveCombatantEdit(combatant.id, { initiative: nextInit });
                              setInlineEditInitId(null);
                            }}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                const parsed = parseInt(e.currentTarget.value, 10);
                                const nextInit = Number.isFinite(parsed) ? parsed : inlineEditInitVal;
                                handleSaveCombatantEdit(combatant.id, { initiative: nextInit });
                                setInlineEditInitId(null);
                              } else if (e.key === 'Escape') {
                                setInlineEditInitId(null);
                              }
                            }}
                            aria-label={`Инициатива ${combatant.name}`}
                            className="w-9 h-8 sm:w-10 sm:h-9 bg-slate-900 border border-amber-500 rounded-xl text-center font-bold text-xs sm:text-sm text-white focus:outline-none shadow"
                          />
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              setInlineEditInitId(combatant.id);
                              setInlineEditInitVal(combatant.initiative);
                            }}
                            className={`w-8 h-8 sm:w-9 sm:h-9 rounded-xl flex items-center justify-center font-bold text-xs sm:text-sm shadow transition hover:scale-105 ${
                              isActive
                                ? 'bg-amber-500 text-slate-950 font-black'
                                : 'bg-slate-950 border border-slate-800 text-slate-200 hover:border-amber-500/50'
                            }`}
                            title="Нажмите, чтобы быстро изменить инициативу (порядок обновится по кнопке «Сортировать»)"
                          >
                            {combatant.initiative}
                          </button>
                        )}
                        <button
                          onClick={() => handleMoveOrder(index, 'down')}
                          disabled={index === combatants.length - 1}
                          className="text-slate-600 hover:text-slate-300 disabled:opacity-0 flex h-6 w-6 items-center justify-center -mr-2.5 pr-2.5 sm:h-auto sm:w-auto sm:-mb-2.5 sm:pb-2.5 sm:-mx-[5px] sm:px-[5px]"
                          title="Опустить ниже в порядке"
                          aria-label="Опустить ниже в порядке"
                        >
                          <ChevronDown className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      {/* Name & Indicators */}
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <h4
                            className={`text-sm sm:text-base font-bold transition truncate ${
                              isActive
                                ? 'text-amber-300 font-rpg text-base sm:text-lg'
                                : combatant.isDefeated
                                ? 'text-slate-500 line-through'
                                : 'text-white'
                            }`}
                          >
                            {combatant.name}
                          </h4>
                          {isNext && (
                            <span className="text-[9px] sm:text-[10px] bg-slate-800 text-slate-400 px-1.5 py-0.2 rounded font-semibold">
                              След.
                            </span>
                          )}
                          {combatant.isDelayed && (
                            <span className="text-[9px] sm:text-[10px] bg-purple-950 border border-purple-800 text-purple-300 px-1.5 py-0.2 rounded font-semibold">
                              Задержан
                            </span>
                          )}
                          {combatant.isDefeated && (
                            <span className="text-[9px] sm:text-[10px] bg-red-950 border border-red-800 text-red-400 px-1.5 py-0.2 rounded font-semibold">
                              Повержен
                            </span>
                          )}
                        </div>

                        <div className="flex items-center gap-2 text-xs text-slate-400 mt-0.5 flex-wrap">
                          <span
                            className={`px-1.5 py-0.2 rounded text-[9px] sm:text-[10px] font-bold uppercase border ${
                              getCreatureTypeMeta(combatant.type).badgeCls
                            }`}
                          >
                            {getCreatureTypeMeta(combatant.type).combatLabel}
                          </span>

                          <span className="flex items-center gap-1 font-semibold text-slate-300 text-xs">
                            <Shield className="w-3 h-3 text-blue-400" /> КД {combatant.armorClass}
                          </span>

                          {linkedPartyMember?.passivePerception !== undefined &&
                            String(linkedPartyMember.passivePerception).trim() !== '' && (
                              <span
                                className="flex items-center gap-1 font-semibold text-emerald-300/90 text-xs"
                                title="Пассивное восприятие"
                              >
                                <Eye className="w-3 h-3 text-emerald-400" /> ПП{' '}
                                {linkedPartyMember.passivePerception}
                              </span>
                            )}

                          {groupMeta && (
                            <button
                              type="button"
                              onClick={() => setGroupModalCombatant(combatant)}
                              className="inline-flex items-center gap-1 px-1.5 py-0.2 rounded text-[10px] font-semibold bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-300 border border-cyan-500/30 transition"
                              title="Настроить группу инициативы"
                            >
                              <Link2 className="w-2.5 h-2.5" />
                              {groupMeta.label}
                            </button>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Middle: Health (HP) bar & Quick Modifiers */}
                    <div className="w-full md:flex-1 md:max-w-sm">
                      <div className="flex items-center gap-2 text-xs font-semibold mb-1">
                        <span className="flex items-center gap-1 text-slate-400 shrink-0">
                          <Heart className="w-3.5 h-3.5 text-rose-400" /> HP:
                        </span>
                        <button
                          onClick={() => setHpModalCombatant(combatant)}
                          className="py-1 font-bold text-xs sm:text-sm text-white hover:text-amber-400 transition shrink-0 whitespace-nowrap"
                          title="Изменить здоровье"
                        >
                          {combatant.hp.current} / {combatant.hp.max}
                          {combatant.hp.temp > 0 && (
                            <span className="text-cyan-400 ml-1">+{combatant.hp.temp} темп</span>
                          )}
                        </button>

                        {/* Visual Bar. Padding plus a matching negative margin
                            widens the click zone without moving anything. */}
                        <div
                          onClick={() => setHpModalCombatant(combatant)}
                          className="-my-1.5 flex-1 min-w-0 cursor-pointer py-1.5"
                          title="Кликните для ввода урона или лечения"
                        >
                          <div className="bg-slate-950 rounded-full h-2.5 sm:h-3 overflow-hidden border border-slate-800">
                            <div
                              className={`h-full transition-all duration-300 ${getHpColor()}`}
                              style={{ width: `${hpPercent}%` }}
                            />
                          </div>
                        </div>
                      </div>

                      {/* Quick inline buttons */}
                      <div className="grid grid-cols-4 sm:flex items-center gap-1.5 mt-1">
                        <button
                          onClick={() => handleQuickInlineDamage(combatant, 5)}
                          className="min-h-8 py-1 px-2 bg-slate-950 hover:bg-red-950 border border-slate-800 text-red-400 rounded-lg text-xs font-bold text-center active:scale-95 transition"
                        >
                          -5
                        </button>
                        <button
                          onClick={() => handleQuickInlineDamage(combatant, 1)}
                          className="min-h-8 py-1 px-2 bg-slate-950 hover:bg-red-950 border border-slate-800 text-red-400 rounded-lg text-xs font-bold text-center active:scale-95 transition"
                        >
                          -1
                        </button>
                        <button
                          onClick={() => handleQuickInlineHeal(combatant, 5)}
                          className="min-h-8 py-1 px-2 bg-slate-950 hover:bg-emerald-950 border border-slate-800 text-emerald-400 rounded-lg text-xs font-bold text-center active:scale-95 transition"
                        >
                          +5
                        </button>
                        <button
                          onClick={() => setHpModalCombatant(combatant)}
                          className="min-h-8 py-1 px-2 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-lg text-xs font-semibold text-center whitespace-nowrap active:scale-95 transition"
                        >
                          Урон/Хил
                        </button>
                      </div>
                    </div>

                    {/* Right: Conditions, Toggles, Actions */}
                    <div className="flex flex-wrap items-center justify-between md:justify-end gap-1.5 pt-0.5 md:pt-0 border-t md:border-t-0 border-slate-800/80">
                      {/* Active Condition badges */}
                      <div className="flex flex-wrap gap-1 items-center flex-1 md:flex-initial">
                        {combatant.conditions.map((cond) => (
                          <span
                            key={cond.id}
                            title={cond.notes || cond.name}
                            className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-lg text-[11px] border font-medium"
                            style={{
                              borderColor: `${cond.color || '#8b5cf6'}60`,
                              backgroundColor: `${cond.color || '#8b5cf6'}20`,
                              color: cond.color || '#cbd5e1',
                            }}
                          >
                            {cond.icon && <span aria-hidden>{cond.icon}</span>}
                            <span>
                              {cond.name.replace(/\s*\([A-Za-z][^)]*\)\s*$/, '').trim()}
                            </span>
                            {cond.roundsRemaining !== null && (
                              <span className="font-bold text-[9px] bg-black/40 px-1 rounded">
                                {cond.roundsRemaining}р
                              </span>
                            )}
                            <button
                              onClick={() => handleRemoveCondition(combatant.id, cond.id)}
                              className="hover:text-red-400 ml-0.5 font-bold"
                              title="Снять статус"
                            >
                              ×
                            </button>
                          </span>
                        ))}

                        <button
                          onClick={() => setConditionModalCombatant(combatant)}
                          aria-label="Добавить состояние"
                          title="Добавить состояние"
                          className="min-h-8 min-w-8 px-2.5 py-1.5 bg-slate-800 hover:bg-slate-700 border border-slate-700 rounded-lg text-slate-300 text-xs font-semibold flex items-center justify-center gap-1 transition"
                        >
                          <Plus className="w-3.5 h-3.5 text-amber-400" />
                          <span className="hidden sm:inline">Статус</span>
                        </button>
                      </div>

                      {/* Defeated & Delayed toggles */}
                      <div className="ml-auto flex items-center gap-1 min-[390px]:gap-1.5 shrink-0">
                        <button
                          onClick={() => handleToggleDelay(combatant.id)}
                          aria-label={combatant.isDelayed ? 'Вернуть в очередь хода' : 'Задержать ход'}
                          className={`p-2 min-[390px]:p-2.5 rounded-lg text-xs transition ${
                            combatant.isDelayed
                              ? 'bg-purple-950 text-purple-300 border border-purple-800'
                              : 'text-slate-500 hover:text-slate-300 bg-slate-900 sm:bg-transparent'
                          }`}
                          title={combatant.isDelayed ? 'Вернуть в очередь хода' : 'Задержать ход: перенести в конец раунда'}
                        >
                          <Clock className="w-4 h-4" />
                        </button>

                        <button
                          onClick={() =>
                            handleUpdateCombatant(combatant.id, { isDefeated: !combatant.isDefeated })
                          }
                          aria-label={combatant.isDefeated ? 'Воскресить' : 'Отметить как повержен'}
                          className={`p-2 min-[390px]:p-2.5 rounded-lg text-xs transition ${
                            combatant.isDefeated
                              ? 'bg-red-950 text-red-400 border border-red-800'
                              : 'text-slate-500 hover:text-slate-300 bg-slate-900 sm:bg-transparent'
                          }`}
                          title={combatant.isDefeated ? 'Воскресить / В сознании' : 'Отметить как повержен'}
                        >
                          💀
                        </button>

                        <button
                          type="button"
                          onClick={() => setGroupModalCombatant(combatant)}
                          aria-label={`Группа инициативы: ${combatant.name}`}
                          className={`p-2 min-[390px]:p-2.5 rounded-lg text-xs transition ${
                            groupMeta
                              ? 'bg-cyan-500/20 text-cyan-300'
                              : 'text-slate-500 hover:text-cyan-300 bg-slate-900 sm:bg-transparent'
                          }`}
                          title={
                            groupMeta
                              ? `${groupMeta.label} — настроить группу`
                              : 'Объединить в группу инициативы / призыв'
                          }
                        >
                          <Link2 className="w-4 h-4" />
                        </button>

                        {hasStatblockData && (
                          <button
                            type="button"
                            onClick={() => openCombatantStatblock(combatant)}
                            aria-label={`Статблок: ${combatant.name}`}
                            className={`p-2 min-[390px]:p-2.5 rounded-lg text-xs transition ${
                              isInspected
                                ? 'bg-amber-500/20 text-amber-300'
                                : 'text-slate-500 hover:text-amber-300 bg-slate-900 sm:bg-transparent'
                            }`}
                            title={
                              combatant.type === 'player'
                                ? 'Открыть карточку героя'
                                : 'Открыть статблок'
                            }
                          >
                            <BookOpen className="w-4 h-4" />
                          </button>
                        )}

                        {combatant.notes && (
                          <button
                            onClick={() =>
                              setNotesToggleOverrides((previous) => ({
                                ...previous,
                                [combatant.id]: !notesOpen,
                              }))
                            }
                            aria-label="Заметки"
                            className={`p-2 min-[390px]:p-2.5 rounded-lg text-xs transition ${
                              notesOpen
                                ? 'bg-amber-500/20 text-amber-300'
                                : 'text-slate-500 hover:text-slate-300 bg-slate-900 sm:bg-transparent'
                            }`}
                            title={
                              combatant.notesVisibleByDefault
                                ? 'Заметки (открыты по умолчанию)'
                                : 'Заметки'
                            }
                          >
                            <FileText className="w-4 h-4" />
                          </button>
                        )}

                        <button
                          onClick={() => setEditingCombatant(combatant)}
                          aria-label={`Редактировать ${combatant.name}`}
                          className="p-2 min-[390px]:p-2.5 text-slate-500 hover:text-amber-400 rounded-lg transition bg-slate-900 sm:bg-transparent"
                          title="Редактировать участника (имя, инициатива, HP, КД, заметки и действия)"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>

                        <button
                          onClick={() => handleRemoveCombatant(combatant.id)}
                          aria-label={`Удалить ${combatant.name} из боя`}
                          className="p-2 min-[390px]:p-2.5 text-slate-500 hover:text-red-400 rounded-lg transition bg-slate-900 sm:bg-transparent"
                          title="Удалить из боя"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Expanded notes */}
                  {notesOpen && combatant.notes && (
                    <div className="px-5 pb-4 pt-1 border-t border-slate-800/80 bg-slate-950/40 rounded-b-2xl text-xs text-slate-300 font-mono whitespace-pre-line max-h-40 sm:max-h-64 overflow-y-auto">
                      <div className="flex items-center justify-between gap-2 mb-1">
                        <span className="text-[10px] uppercase font-bold text-amber-400/90 block">
                          Заметки:
                        </span>
                        {combatant.notesVisibleByDefault && (
                          <span className="text-[9px] text-amber-400/80 font-sans font-semibold uppercase tracking-wider">
                            открыто по умолчанию
                          </span>
                        )}
                      </div>
                      {combatant.notes}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {inspector}
          </div>

          {/* Combat Log Drawer */}
          {journal}
        </div>
      )}

      </>
      )}

      {/* Modals */}
      <HpAdjustModal
        isOpen={hpModalCombatant !== null}
        onClose={() => setHpModalCombatant(null)}
        combatant={hpModalCombatant}
        onApplyHpChange={handleApplyHpChange}
      />

      <ConditionPickerModal
        isOpen={conditionModalCombatant !== null}
        onClose={() => setConditionModalCombatant(null)}
        combatant={conditionModalCombatant}
        onAddCondition={handleAddCondition}
      />

      <AddCombatantModal
        isOpen={isAddCombatantOpen}
        onClose={() => {
          setIsAddCombatantOpen(false);
          setSummonTargetCombatantId(null);
        }}
        templates={templates}
        party={party}
        existingCombatants={combatState?.combatants || []}
        diceSystem={combatState?.diceSystem || 'd20'}
        initialAttachToCombatantId={summonTargetCombatantId}
        onAddCombatants={(newOnes, options) => {
          const state = combatState ?? createInitialCombatState();
          if (options?.attachToCombatantId) {
            const { combatants: groupedCombatants, nextTurnIndex } = attachNewCombatantsToGroup(
              state.combatants,
              newOnes,
              options.attachToCombatantId,
              state.currentTurnIndex,
              state.isActive
            );
            const targetName =
              state.combatants.find((c) => c.id === options.attachToCombatantId)?.name || 'группу';
            onUpdateCombatState({
              ...state,
              combatants: groupedCombatants,
              currentTurnIndex: nextTurnIndex,
              log: [
                {
                  id: makeLogId('summon'),
                  timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
                  round: state.round,
                  message: `Добавлено в инициативу (${targetName}): ${newOnes.map((c) => c.name).join(', ')}`,
                  type: 'system',
                },
                ...state.log,
              ],
            });
            return;
          }

          const combined = [...state.combatants, ...newOnes];
          const { sortedCombatants, nextTurnIndex } = state.isActive
            ? sortCombatantsPreservingTurn(combined, state.currentTurnIndex, state.isActive)
            : {
                sortedCombatants: sortCombatantsForPreparation(combined, templates),
                nextTurnIndex: 0,
              };
          onUpdateCombatState({
            ...state,
            combatants: sortedCombatants,
            currentTurnIndex: nextTurnIndex,
          });
        }}
      />

      <InitiativeGroupModal
        isOpen={groupModalCombatant !== null}
        onClose={() => setGroupModalCombatant(null)}
        combatant={groupModalCombatant}
        combatants={combatState?.combatants || []}
        onMergeIntoGroup={handleMergeIntoGroup}
        onRemoveFromGroup={handleRemoveFromGroup}
        onDisbandGroup={handleDisbandGroup}
        onMoveMember={handleMoveGroupMemberById}
        onAddSummon={handleOpenSummonForCombatant}
      />

      {modalStatblockCombatant && (
        <CombatantStatblockModal
          isOpen
          onClose={() => setModalStatblockCombatant(null)}
          combatant={modalStatblockCombatant}
          linkedTemplate={modalStatblockTemplate}
          linkedPartyMember={modalStatblockPartyMember}
          isActiveTurn={currentActive?.id === modalStatblockCombatant.id}
          onLogRoll={handleLogStatblockRoll}
          onAdjustHp={(target) => {
            setModalStatblockCombatant(null);
            setHpModalCombatant(target);
          }}
          onAddCondition={(target) => {
            setModalStatblockCombatant(null);
            setConditionModalCombatant(target);
          }}
        />
      )}

      <EditCombatantModal
        isOpen={editingCombatant !== null}
        onClose={() => setEditingCombatant(null)}
        combatant={editingCombatant}
        diceSystem={combatState?.diceSystem || 'd20'}
        onSave={handleSaveCombatantEdit}
      />

      <PartySelectionModal
        isOpen={isPartyModalOpen}
        onClose={() => setIsPartyModalOpen(false)}
        party={party}
        combatants={combatState?.combatants || []}
        onAddPartyMembers={handleAddPartyMembers}
      />

      {/* Quick Load Encounter Modal */}
      <QuickLoadEncounterModal
        isOpen={isLoadEncounterOpen}
        onClose={() => setIsLoadEncounterOpen(false)}
        encounters={encounters}
        onSelect={handleLoadEncounter}
      />
    </div>
  );
};
