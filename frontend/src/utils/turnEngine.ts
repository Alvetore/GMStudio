import { ActiveCombatState, CombatLogEntry } from '../types/combat';
import {
  cleanupSingletonGroups,
  findNextTurn,
  findPrevTurn,
  isCombatantEligibleForTurn,
  sortCombatantsPreservingTurn,
} from './combatUtils';

/**
 * Pure combat turn transitions. Each function takes the current combat state
 * and returns the next one (the same reference when nothing changes, so
 * callers may pass the result straight to a state setter).
 *
 * Extracted verbatim from CombatTrackerView so the turn rules can be unit
 * tested without mounting the component tree.
 */

function nowTime(): string {
  return new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export function makeLogId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
}

export function buildStartCombat(state: ActiveCombatState): ActiveCombatState {
  if (state.combatants.length === 0) return state;

  const { sortedCombatants } = sortCombatantsPreservingTurn(state.combatants, 0, false);
  const preparedCombatants = sortedCombatants.map((combatant) =>
    combatant.isDelayed ? { ...combatant, isDelayed: false } : combatant
  );
  const firstTurn = findNextTurn(preparedCombatants, -1);
  if (!firstTurn) return state;
  const firstCombatant = preparedCombatants[firstTurn.index];

  const newLog: CombatLogEntry[] = [
    {
      id: makeLogId('start'),
      timestamp: nowTime(),
      round: 1,
      message: `Бой начался! Раунд 1. Первый ходит: ${firstCombatant.name} (инициатива ${firstCombatant.initiative})`,
      type: 'round',
    },
    ...state.log,
  ];

  return {
    ...state,
    isActive: true,
    round: 1,
    currentTurnIndex: firstTurn.index,
    combatants: preparedCombatants,
    log: newLog,
    turnHistory: [],
  };
}

export function applyNextTurn(state: ActiveCombatState): ActiveCombatState {
  if (state.combatants.length === 0) return state;

  const nextTurn = findNextTurn(state.combatants, state.currentTurnIndex);
  if (!nextTurn) return state;

  const nextIndex = nextTurn.index;
  const nextRound = state.round + nextTurn.roundIncrement;

  // Check if round finished
  const logMsg = nextTurn.roundIncrement > 0 ? `--- НАЧАЛО РАУНДА ${nextRound} ---` : '';

  // Decrement conditions for the combatant finishing their turn
  const currentCombatant = state.combatants[state.currentTurnIndex];
  const conditionsBefore = currentCombatant
    ? currentCombatant.conditions.map((condition) => ({ ...condition }))
    : [];
  let updatedCombatants = [...state.combatants];

  if (currentCombatant) {
    const updatedConditions = currentCombatant.conditions
      .map((cond) => {
        if (cond.roundsRemaining !== null) {
          return { ...cond, roundsRemaining: cond.roundsRemaining - 1 };
        }
        return cond;
      })
      .filter((cond) => cond.roundsRemaining === null || cond.roundsRemaining > 0);

    updatedCombatants = updatedCombatants.map((c, i) =>
      i === state.currentTurnIndex ? { ...c, conditions: updatedConditions } : c
    );
  }

  let nextCombatant = updatedCombatants[nextIndex];
  let delayCompleted = false;
  if (nextCombatant.isDelayed) {
    delayCompleted = true;
    updatedCombatants = updatedCombatants.map((c, i) =>
      i === nextIndex ? { ...c, isDelayed: false } : c
    );
    nextCombatant = updatedCombatants[nextIndex];
  }
  const turnMsg = `Ход перешел к: ${nextCombatant.name} (Инициатива ${nextCombatant.initiative})${
    delayCompleted ? ' — задержка завершена' : ''
  }`;

  const turnHistory = [
    ...(state.turnHistory ?? []),
    {
      fromCombatantId: currentCombatant?.id,
      toCombatantId: nextCombatant.id,
      fromRound: state.round,
      toRound: nextRound,
      conditionsBefore,
      delayedClearedId: delayCompleted ? nextCombatant.id : undefined,
    },
  ].slice(-50);

  const logsToAdd: CombatLogEntry[] = [];
  const timeStr = nowTime();

  if (logMsg) {
    logsToAdd.push({
      id: makeLogId('round'),
      timestamp: timeStr,
      round: nextRound,
      message: logMsg,
      type: 'round',
    });
  }
  logsToAdd.push({
    id: makeLogId('turn'),
    timestamp: timeStr,
    round: nextRound,
    message: turnMsg,
    type: 'turn',
  });

  return {
    ...state,
    round: nextRound,
    currentTurnIndex: nextIndex,
    combatants: updatedCombatants,
    log: [...logsToAdd, ...state.log.slice(0, 198)],
    turnHistory,
  };
}

export function applyPrevTurn(state: ActiveCombatState): ActiveCombatState {
  if (state.combatants.length === 0) return state;

  const history = state.turnHistory ?? [];
  const snapshot = history[history.length - 1];
  const currentCombatant = state.combatants[state.currentTurnIndex];

  if (
    snapshot &&
    currentCombatant?.id === snapshot.toCombatantId &&
    state.round === snapshot.toRound
  ) {
    const restoredCombatants = state.combatants.map((combatant) => {
      let restored = combatant;
      if (snapshot.fromCombatantId && combatant.id === snapshot.fromCombatantId) {
        restored = {
          ...restored,
          conditions: snapshot.conditionsBefore.map((condition) => ({ ...condition })),
        };
      }
      if (snapshot.delayedClearedId && combatant.id === snapshot.delayedClearedId) {
        restored = { ...restored, isDelayed: true };
      }
      return restored;
    });

    const restoredIndex = snapshot.fromCombatantId
      ? restoredCombatants.findIndex((combatant) => combatant.id === snapshot.fromCombatantId)
      : -1;

    return {
      ...state,
      round: snapshot.fromRound,
      currentTurnIndex:
        restoredIndex !== -1 ? restoredIndex : Math.max(0, state.currentTurnIndex - 1),
      combatants: restoredCombatants,
      turnHistory: history.slice(0, -1),
    };
  }

  const prev = findPrevTurn(state.combatants, state.currentTurnIndex, state.round);
  if (!prev) return state;

  return {
    ...state,
    round: prev.round,
    currentTurnIndex: prev.index,
  };
}

export function buildResetCombat(state: ActiveCombatState): ActiveCombatState {
  return {
    ...state,
    isActive: false,
    round: 1,
    currentTurnIndex: 0,
    combatants: state.combatants.map((combatant) =>
      combatant.isDelayed ? { ...combatant, isDelayed: false } : combatant
    ),
    turnHistory: [],
  };
}

export function applyRemoveCombatant(
  state: ActiveCombatState,
  id: string
): ActiveCombatState {
  const idx = state.combatants.findIndex((c) => c.id === id);
  if (idx === -1) return state;
  const updated = cleanupSingletonGroups(state.combatants.filter((c) => c.id !== id));

  let nextTurnIndex = state.currentTurnIndex;
  let nextRound = state.round;
  if (updated.length === 0) {
    nextTurnIndex = 0;
    nextRound = 1;
  } else if (state.isActive && idx === state.currentTurnIndex) {
    // Removing the active combatant passes the turn to the next eligible
    // participant, skipping defeated NPCs and wrapping the round if needed.
    const next = findNextTurn(updated, idx - 1);
    if (next) {
      nextTurnIndex = next.index;
      nextRound += next.roundIncrement;
    } else {
      nextTurnIndex = 0;
    }
  } else if (idx < state.currentTurnIndex) {
    nextTurnIndex = Math.max(0, nextTurnIndex - 1);
  } else if (nextTurnIndex >= updated.length) {
    nextTurnIndex = 0;
  }

  return {
    ...state,
    isActive: updated.length === 0 ? false : state.isActive,
    round: nextRound,
    combatants: updated,
    currentTurnIndex: nextTurnIndex,
  };
}

/**
 * Delay = move the combatant to the end of the current round. The badge
 * stays until their postponed turn actually starts.
 */
export function applyToggleDelay(
  state: ActiveCombatState,
  combatantId: string
): ActiveCombatState {
  const target = state.combatants.find((c) => c.id === combatantId);
  if (!target) return state;

  const makeLog = (message: string): CombatLogEntry => ({
    id: `delay-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    timestamp: nowTime(),
    round: state.round,
    message,
    type: 'system',
  });

  if (target.isDelayed) {
    return {
      ...state,
      combatants: state.combatants.map((c) =>
        c.id === combatantId ? { ...c, isDelayed: false } : c
      ),
      log: [makeLog(`${target.name} снова в очереди хода`), ...state.log],
    };
  }

  if (!state.isActive) {
    return {
      ...state,
      combatants: state.combatants.map((c) =>
        c.id === combatantId ? { ...c, isDelayed: true } : c
      ),
      log: [makeLog(`${target.name} отмечен как задержавший ход`), ...state.log],
    };
  }

  const activeId = state.combatants[state.currentTurnIndex]?.id;
  const fromIndex = state.combatants.findIndex((c) => c.id === combatantId);
  const reordered = [...state.combatants];
  const [moved] = reordered.splice(fromIndex, 1);
  reordered.push({
    ...moved,
    isDelayed: true,
    initiativeGroupId: undefined,
    groupOrderLocked: undefined,
  });
  const cleanedReordered = cleanupSingletonGroups(reordered);

  let nextTurnIndex: number;
  if (activeId === combatantId) {
    const movedIndex = cleanedReordered.length - 1;
    const nextEligible = cleanedReordered.findIndex(
      (combatant, index) =>
        index >= fromIndex && index < movedIndex && isCombatantEligibleForTurn(combatant)
    );
    if (nextEligible !== -1) {
      nextTurnIndex = nextEligible;
    } else {
      // Nobody else can act before the delayed combatant. Keep the turn on
      // them and clear the marker so it cannot stay stuck forever.
      nextTurnIndex = movedIndex;
      cleanedReordered[movedIndex] = { ...cleanedReordered[movedIndex], isDelayed: false };
    }
  } else {
    const activeIndex = cleanedReordered.findIndex((c) => c.id === activeId);
    nextTurnIndex =
      activeIndex !== -1
        ? activeIndex
        : Math.max(0, Math.min(state.currentTurnIndex, cleanedReordered.length - 1));
  }

  return {
    ...state,
    combatants: cleanedReordered,
    currentTurnIndex: nextTurnIndex,
    log: [
      makeLog(`${target.name} задерживает ход и переносится в конец раунда`),
      ...state.log,
    ],
  };
}

export function applyMoveOrder(
  state: ActiveCombatState,
  index: number,
  direction: 'up' | 'down'
): ActiveCombatState {
  const targetIndex = direction === 'up' ? index - 1 : index + 1;
  if (targetIndex < 0 || targetIndex >= state.combatants.length) return state;

  const list = [...state.combatants];
  const activeId =
    state.currentTurnIndex >= 0 && state.currentTurnIndex < list.length
      ? list[state.currentTurnIndex]?.id
      : null;

  const current = list[index];
  const neighbor = list[targetIndex];
  const currentGroup = current.initiativeGroupId;
  const neighborGroup = neighbor.initiativeGroupId;

  // 1. Moving within the same initiative group: swap and mark group order as manually locked
  if (currentGroup && currentGroup === neighborGroup) {
    const [moved] = list.splice(index, 1);
    list.splice(targetIndex, 0, moved);
    const lockedList = list.map((item) =>
      item.initiativeGroupId === currentGroup ? { ...item, groupOrderLocked: true } : item
    );
    const nextTurnIndex = activeId
      ? Math.max(0, lockedList.findIndex((item) => item.id === activeId))
      : state.currentTurnIndex;
    return {
      ...state,
      combatants: lockedList,
      currentTurnIndex: nextTurnIndex,
    };
  }

  // 2. Moving across a group boundary: keep initiative groups contiguous by moving whole blocks
  if (currentGroup || neighborGroup) {
    const findBlockRange = (pos: number): [number, number] => {
      const gid = list[pos].initiativeGroupId;
      if (!gid) return [pos, pos];
      let start = pos;
      let end = pos;
      while (start > 0 && list[start - 1].initiativeGroupId === gid) start -= 1;
      while (end < list.length - 1 && list[end + 1].initiativeGroupId === gid) end += 1;
      return [start, end];
    };

    const [curStart, curEnd] = findBlockRange(index);
    const [nbrStart, nbrEnd] = findBlockRange(targetIndex);

    const curSlice = list.slice(curStart, curEnd + 1);
    const nbrSlice = list.slice(nbrStart, nbrEnd + 1);

    const reordered =
      direction === 'up'
        ? [
            ...list.slice(0, nbrStart),
            ...curSlice,
            ...nbrSlice,
            ...list.slice(curEnd + 1),
          ]
        : [
            ...list.slice(0, curStart),
            ...nbrSlice,
            ...curSlice,
            ...list.slice(nbrEnd + 1),
          ];

    const nextTurnIndex = activeId
      ? Math.max(0, reordered.findIndex((item) => item.id === activeId))
      : state.currentTurnIndex;
    return {
      ...state,
      combatants: reordered,
      currentTurnIndex: nextTurnIndex,
    };
  }

  // 3. Plain swap between two ungrouped combatants
  const [moved] = list.splice(index, 1);
  list.splice(targetIndex, 0, moved);

  // Adjust turn index if current active was moved
  let newTurn = state.currentTurnIndex;
  if (state.currentTurnIndex === index) {
    newTurn = targetIndex;
  } else if (state.currentTurnIndex === targetIndex) {
    newTurn = index;
  }

  return {
    ...state,
    combatants: list,
    currentTurnIndex: newTurn,
  };
}
