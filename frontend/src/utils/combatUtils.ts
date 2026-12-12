import { Combatant, CreatureTemplate, DiceSystem, Encounter } from '../types/combat';
import { rollInitiativeForSystem } from './dice';

/**
 * Sorts combatants by initiative descending.
 * Tie-breaker 1: initiative modifier descending.
 * Tie-breaker 2: name alphabetical.
 *
 * If combat is active and currentTurnIndex is valid, preserves the active combatant's
 * turn by locating their ID in the newly sorted array and returning the new index.
 */
export function sortCombatantsPreservingTurn(
  combatants: Combatant[],
  currentTurnIndex: number = 0,
  isActive: boolean = false
): { sortedCombatants: Combatant[]; nextTurnIndex: number } {
  if (!combatants || combatants.length === 0) {
    return { sortedCombatants: [], nextTurnIndex: 0 };
  }

  if (combatants.length === 1) {
    return { sortedCombatants: [...combatants], nextTurnIndex: 0 };
  }

  // 1. Identify the currently active combatant before sorting
  const currentActiveId =
    isActive && currentTurnIndex >= 0 && currentTurnIndex < combatants.length
      ? combatants[currentTurnIndex]?.id
      : null;

  // 2. Perform stable sort
  const sortedCombatants = [...combatants].sort((a, b) => {
    // Keep postponed turns at the end in their original delay order, even
    // when reinforcements trigger a fresh initiative sort.
    if (isActive && (a.isDelayed || b.isDelayed)) {
      return Number(!!a.isDelayed) - Number(!!b.isDelayed);
    }
    // Primary: initiative descending
    if (b.initiative !== a.initiative) {
      return b.initiative - a.initiative;
    }
    // Tie-breaker 1: initiative modifier descending
    const modA = a.initiativeModifier ?? 0;
    const modB = b.initiativeModifier ?? 0;
    if (modB !== modA) {
      return modB - modA;
    }
    // Tie-breaker 2: name alphabetical
    return a.name.localeCompare(b.name, 'ru');
  });

  // 3. Recalculate nextTurnIndex
  let nextTurnIndex: number;
  if (isActive && currentActiveId) {
    const foundIndex = sortedCombatants.findIndex((c) => c.id === currentActiveId);
    nextTurnIndex =
      foundIndex !== -1
        ? foundIndex
        : Math.min(currentTurnIndex, sortedCombatants.length - 1);
  } else if (isActive) {
    nextTurnIndex = Math.max(0, Math.min(currentTurnIndex, sortedCombatants.length - 1));
  } else {
    nextTurnIndex = 0;
  }

  return { sortedCombatants, nextTurnIndex };
}

/**
 * A defeated NPC is skipped. Defeated players stay in the rotation because
 * they may still need death-saving throws at 0 HP.
 */
export function isCombatantEligibleForTurn(combatant: Combatant): boolean {
  return !combatant.isDefeated || combatant.type === 'player';
}

/**
 * Finds the next combatant who can take a turn, wrapping around the round.
 * Returns null when nobody is eligible (all enemies are defeated and no players remain).
 */
export function findNextTurn(
  combatants: Combatant[],
  currentTurnIndex: number
): { index: number; roundIncrement: number } | null {
  const total = combatants.length;
  if (total === 0) return null;

  let index = Math.min(Math.max(currentTurnIndex, -1), total - 1);
  let roundIncrement = 0;

  for (let step = 0; step < total; step += 1) {
    index += 1;
    if (index >= total) {
      index = 0;
      roundIncrement += 1;
    }
    if (isCombatantEligibleForTurn(combatants[index])) {
      return { index, roundIncrement };
    }
  }

  return null;
}

/**
 * Finds the highest numeric suffix already used by combatants sharing `baseName`
 * so reinforcements or additional copies keep distinct numbers (1, 2, 3...).
 */
export function getMaxExistingCombatantNumber(
  combatants: Combatant[],
  baseName: string
): number {
  const trimmed = baseName.trim();
  if (!trimmed) return 0;
  const escaped = trimmed.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const pattern = new RegExp(`^${escaped}(?:\\s+(\\d+))?$`, 'i');
  let maxNumber = 0;
  for (const combatant of combatants) {
    const match = combatant.name.trim().match(pattern);
    if (!match) continue;
    const number = match[1] ? parseInt(match[1], 10) : 1;
    if (Number.isFinite(number)) {
      maxNumber = Math.max(maxNumber, number);
    }
  }
  return maxNumber;
}

export function findPrevTurn(
  combatants: Combatant[],
  currentTurnIndex: number,
  currentRound: number
): { index: number; round: number } | null {
  const total = combatants.length;
  if (total === 0) return null;

  let index = Math.min(Math.max(currentTurnIndex, 0), total - 1);
  let round = Math.max(1, currentRound);

  for (let step = 0; step < total; step += 1) {
    index -= 1;
    if (index < 0) {
      if (round <= 1) return null;
      index = total - 1;
      round -= 1;
    }
    if (isCombatantEligibleForTurn(combatants[index])) {
      return { index, round };
    }
  }

  return null;
}

export function createCombatantsFromEncounter(
  encounter: Encounter,
  templates: CreatureTemplate[],
  diceSystem: DiceSystem,
  existingCombatants: Combatant[] = [],
  idPrefix: string = 'enc-m'
): Combatant[] {
  const created: Combatant[] = [];
  const allCombatants = [...existingCombatants];

  for (const monster of encounter.monsters) {
    const linkedTemplate = monster.templateId
      ? templates.find((template) => template.id === monster.templateId)
      : undefined;
    const baseName = monster.name.trim();
    const maxExistingNumber = getMaxExistingCombatantNumber(allCombatants, baseName);

    for (let i = 1; i <= monster.count; i += 1) {
      const num = maxExistingNumber + i;
      const name = maxExistingNumber > 0 || monster.count > 1 ? `${baseName} ${num}` : baseName;
      const { total: initVal } = rollInitiativeForSystem(diceSystem, monster.initiativeModifier);

      const combatant: Combatant = {
        id: `${idPrefix}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}-${i}`,
        name,
        type: monster.type,
        initiative: initVal,
        initiativeModifier: monster.initiativeModifier,
        hp: {
          current: monster.maxHp,
          max: monster.maxHp,
          temp: 0,
        },
        armorClass: monster.armorClass,
        conditions: [],
        notes: monster.notes || '',
        actionsAndAttacks: monster.actionsAndAttacks || linkedTemplate?.actionsAndAttacks,
        statblock: monster.statblock || linkedTemplate?.statblock,
        catalogId: monster.catalogId || linkedTemplate?.catalogId,
        sourceUrl: linkedTemplate?.sourceUrl,
        notesVisibleByDefault: Boolean(linkedTemplate?.notesVisibleByDefault),
        isDefeated: false,
        isDelayed: false,
        templateId: monster.templateId,
      };
      created.push(combatant);
      allCombatants.push(combatant);
    }
  }

  return created;
}
