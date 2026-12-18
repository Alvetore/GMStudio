import { Combatant, CreatureTemplate, DiceSystem, Encounter } from '../types/combat';
import { rollInitiativeForSystem } from './dice';

interface InitiativeBlock {
  groupId?: string;
  members: Combatant[];
  firstIndex: number;
}

/**
 * Parses a D&D Challenge Rating string (e.g. "1/8", "1/4", "1/2", "0", "2", "15")
 * into a numeric value for ordering. Returns null when CR is missing or non-numeric.
 */
export function parseCrValue(cr?: string): number | null {
  if (!cr) return null;
  const cleaned = cr.trim().replace(/^cr\s*/i, '').replace(',', '.');
  if (!cleaned) return null;

  const fractionMatch = cleaned.match(/^(\d+(?:\.\d+)?)\s*\/\s*(\d+(?:\.\d+)?)$/);
  if (fractionMatch) {
    const num = parseFloat(fractionMatch[1]);
    const den = parseFloat(fractionMatch[2]);
    if (Number.isFinite(num) && Number.isFinite(den) && den > 0) {
      return num / den;
    }
    return null;
  }

  const parsed = Number(cleaned);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
}

export function getCombatantCr(
  combatant: Combatant,
  templates?: CreatureTemplate[]
): string | undefined {
  if (combatant.cr) return combatant.cr;
  if (combatant.templateId && templates) {
    return templates.find((template) => template.id === combatant.templateId)?.cr;
  }
  return undefined;
}

/**
 * Strips group metadata from any group that has fewer than 2 remaining members.
 */
export function cleanupSingletonGroups(combatants: Combatant[]): Combatant[] {
  const counts = new Map<string, number>();
  for (const combatant of combatants) {
    if (combatant.initiativeGroupId) {
      counts.set(
        combatant.initiativeGroupId,
        (counts.get(combatant.initiativeGroupId) ?? 0) + 1
      );
    }
  }

  let changed = false;
  const cleaned = combatants.map((combatant) => {
    if (
      combatant.initiativeGroupId &&
      (counts.get(combatant.initiativeGroupId) ?? 0) < 2
    ) {
      changed = true;
      return {
        ...combatant,
        initiativeGroupId: undefined,
        groupOrderLocked: undefined,
      };
    }
    return combatant;
  });

  return changed ? cleaned : combatants;
}

function orderGroupMembers(members: Combatant[]): Combatant[] {
  if (members.length <= 1) return members;
  const isLocked = members.some((member) => member.groupOrderLocked);
  if (isLocked) return members;

  const players = members.filter((member) => member.type === 'player');
  if (players.length === 0 || players.length === members.length) {
    return members;
  }
  const others = members.filter((member) => member.type !== 'player');
  return [...players, ...others];
}

function buildInitiativeBlocks(combatants: Combatant[]): InitiativeBlock[] {
  const cleaned = cleanupSingletonGroups(combatants);
  const visitedGroups = new Set<string>();
  const blocks: InitiativeBlock[] = [];

  for (let i = 0; i < cleaned.length; i += 1) {
    const combatant = cleaned[i];
    if (!combatant.initiativeGroupId) {
      blocks.push({ members: [combatant], firstIndex: i });
      continue;
    }
    if (visitedGroups.has(combatant.initiativeGroupId)) continue;
    visitedGroups.add(combatant.initiativeGroupId);

    const rawMembers = cleaned.filter(
      (item) => item.initiativeGroupId === combatant.initiativeGroupId
    );
    const ordered = orderGroupMembers(rawMembers);
    const groupInit =
      ordered.find((member) => member.type === 'player')?.initiative ?? ordered[0].initiative;
    const syncedMembers = ordered.map((member) =>
      member.initiative === groupInit ? member : { ...member, initiative: groupInit }
    );

    blocks.push({
      groupId: combatant.initiativeGroupId,
      members: syncedMembers,
      firstIndex: i,
    });
  }

  return blocks;
}

function resolveTurnIndex(
  combatants: Combatant[],
  activeId: string | null,
  previousIndex: number,
  isActive: boolean
): number {
  if (combatants.length === 0) return 0;
  if (isActive && activeId) {
    const foundIndex = combatants.findIndex((c) => c.id === activeId);
    return foundIndex !== -1 ? foundIndex : Math.min(previousIndex, combatants.length - 1);
  }
  if (isActive) {
    return Math.max(0, Math.min(previousIndex, combatants.length - 1));
  }
  return 0;
}

/**
 * Sorts combatants by initiative descending, keeping initiative groups together.
 * Inside a group containing players, players are placed first unless the DM
 * manually reordered that group (`groupOrderLocked`).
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
    return { sortedCombatants: cleanupSingletonGroups([...combatants]), nextTurnIndex: 0 };
  }

  // 1. Identify the currently active combatant before sorting
  const currentActiveId =
    isActive && currentTurnIndex >= 0 && currentTurnIndex < combatants.length
      ? combatants[currentTurnIndex]?.id
      : null;

  // 2. Group-aware stable sort
  const blocks = buildInitiativeBlocks(combatants);
  const getBlockModifier = (block: InitiativeBlock): number => {
    const leadPlayer = block.members.find((member) => member.type === 'player');
    if (leadPlayer) return leadPlayer.initiativeModifier ?? 0;
    return Math.max(...block.members.map((member) => member.initiativeModifier ?? 0));
  };

  blocks.sort((a, b) => {
    // Keep postponed turns at the end in their original delay order, even
    // when reinforcements trigger a fresh initiative sort.
    if (isActive && (a.members[0].isDelayed || b.members[0].isDelayed)) {
      return Number(!!a.members[0].isDelayed) - Number(!!b.members[0].isDelayed);
    }
    const initA = a.members[0].initiative;
    const initB = b.members[0].initiative;
    if (initB !== initA) {
      return initB - initA;
    }
    const modA = getBlockModifier(a);
    const modB = getBlockModifier(b);
    if (modB !== modA) {
      return modB - modA;
    }
    return a.members[0].name.localeCompare(b.members[0].name, 'ru');
  });

  const sortedCombatants = blocks.flatMap((block) => block.members);
  const nextTurnIndex = resolveTurnIndex(
    sortedCombatants,
    currentActiveId,
    currentTurnIndex,
    isActive
  );

  return { sortedCombatants, nextTurnIndex };
}

/**
 * Default pre-combat ordering: players first (preserving party order),
 * followed by monsters/NPCs ordered from highest Challenge Rating (CR) to lowest.
 * Keeps initiative groups contiguous and places players first inside unlocked groups.
 */
export function sortCombatantsForPreparation(
  combatants: Combatant[],
  templates?: CreatureTemplate[]
): Combatant[] {
  if (!combatants || combatants.length <= 1) {
    return cleanupSingletonGroups([...(combatants || [])]);
  }

  const blocks = buildInitiativeBlocks(combatants);
  const playerBlocks: InitiativeBlock[] = [];
  const otherBlocks: InitiativeBlock[] = [];

  for (const block of blocks) {
    if (block.members.some((member) => member.type === 'player')) {
      playerBlocks.push(block);
    } else {
      otherBlocks.push(block);
    }
  }

  const getBlockMaxCr = (block: InitiativeBlock): number => {
    let best = -1;
    for (const member of block.members) {
      const value = parseCrValue(getCombatantCr(member, templates));
      if (value !== null && value > best) {
        best = value;
      }
    }
    return best;
  };

  const getBlockMaxHp = (block: InitiativeBlock): number =>
    Math.max(...block.members.map((member) => member.hp.max));

  otherBlocks.sort((a, b) => {
    const crA = getBlockMaxCr(a);
    const crB = getBlockMaxCr(b);
    if (crB !== crA) return crB - crA;

    const hpA = getBlockMaxHp(a);
    const hpB = getBlockMaxHp(b);
    if (hpB !== hpA) return hpB - hpA;

    return a.firstIndex - b.firstIndex;
  });

  return [...playerBlocks, ...otherBlocks].flatMap((block) => block.members);
}

/**
 * Returns true if combatants are already in non-increasing initiative order
 * with all initiative groups contiguous.
 */
export function isCombatantsSortedByInitiative(combatants: Combatant[]): boolean {
  if (combatants.length <= 1) return true;

  // Check group contiguity
  const seenClosedGroups = new Set<string>();
  let currentGroup: string | undefined;
  for (const combatant of combatants) {
    const gid = combatant.initiativeGroupId;
    if (gid !== currentGroup) {
      if (currentGroup) seenClosedGroups.add(currentGroup);
      if (gid && seenClosedGroups.has(gid)) return false;
      currentGroup = gid;
    }
  }

  // Check initiative non-increasing order
  for (let i = 1; i < combatants.length; i += 1) {
    if (combatants[i].initiative > combatants[i - 1].initiative) {
      return false;
    }
  }

  return true;
}

/**
 * Updates initiative for a combatant and all members sharing their initiative group.
 */
export function setCombatantInitiative(
  combatants: Combatant[],
  combatantId: string,
  nextInitiative: number
): Combatant[] {
  const target = combatants.find((combatant) => combatant.id === combatantId);
  if (!target) return combatants;
  const groupId = target.initiativeGroupId;
  return combatants.map((combatant) => {
    if (combatant.id === combatantId || (groupId && combatant.initiativeGroupId === groupId)) {
      return { ...combatant, initiative: nextInitiative };
    }
    return combatant;
  });
}

/**
 * Merges `anchorId` and `memberIdsToAdd` (plus any existing members of their groups)
 * into a single contiguous initiative group.
 * If any merged member is a player, players lead the group and provide its initiative.
 */
export function mergeCombatantsIntoGroup(
  combatants: Combatant[],
  anchorId: string,
  memberIdsToAdd: string[],
  currentTurnIndex: number = 0,
  isActive: boolean = false
): { combatants: Combatant[]; nextTurnIndex: number; groupId: string | null } {
  const anchor = combatants.find((c) => c.id === anchorId);
  if (!anchor) {
    return { combatants, nextTurnIndex: currentTurnIndex, groupId: null };
  }

  const seedIds = new Set<string>([anchorId, ...memberIdsToAdd]);
  const involvedGroupIds = new Set<string>();
  for (const combatant of combatants) {
    if (seedIds.has(combatant.id) && combatant.initiativeGroupId) {
      involvedGroupIds.add(combatant.initiativeGroupId);
    }
  }

  const mergedMembers = combatants.filter(
    (combatant) =>
      seedIds.has(combatant.id) ||
      (combatant.initiativeGroupId !== undefined &&
        involvedGroupIds.has(combatant.initiativeGroupId))
  );

  if (mergedMembers.length < 2) {
    return { combatants, nextTurnIndex: currentTurnIndex, groupId: null };
  }

  const currentActiveId =
    isActive && currentTurnIndex >= 0 && currentTurnIndex < combatants.length
      ? combatants[currentTurnIndex]?.id
      : null;

  const groupId =
    anchor.initiativeGroupId ??
    `grp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

  const leadPlayer =
    (anchor.type === 'player' ? anchor : undefined) ??
    mergedMembers.find((member) => member.type === 'player');
  const sharedInitiative = leadPlayer ? leadPlayer.initiative : anchor.initiative;

  // Enforce player-first ordering when forming/expanding a group
  const orderedMembers = [
    ...mergedMembers.filter((member) => member.type === 'player'),
    ...mergedMembers.filter((member) => member.type !== 'player'),
  ].map((member) => ({
    ...member,
    initiative: sharedInitiative,
    initiativeGroupId: groupId,
    groupOrderLocked: undefined,
  }));

  const mergedIdSet = new Set(orderedMembers.map((member) => member.id));
  const anchorPositionTargetId = leadPlayer ? leadPlayer.id : anchor.id;

  const result: Combatant[] = [];
  let inserted = false;
  for (const combatant of combatants) {
    if (combatant.id === anchorPositionTargetId && !inserted) {
      result.push(...orderedMembers);
      inserted = true;
      continue;
    }
    if (mergedIdSet.has(combatant.id)) continue;
    result.push(combatant);
  }
  if (!inserted) {
    result.push(...orderedMembers);
  }

  const cleaned = cleanupSingletonGroups(result);
  const nextTurnIndex = resolveTurnIndex(cleaned, currentActiveId, currentTurnIndex, isActive);
  return { combatants: cleaned, nextTurnIndex, groupId };
}

/**
 * Inserts newly created combatants directly into the initiative group of `targetCombatantId`
 * (creating a group on `targetCombatantId` if it was solo). New combatants adopt the target's
 * initiative and are placed right after the target (keeping players first unless locked).
 */
export function attachNewCombatantsToGroup(
  existingCombatants: Combatant[],
  newCombatants: Combatant[],
  targetCombatantId: string,
  currentTurnIndex: number = 0,
  isActive: boolean = false
): { combatants: Combatant[]; nextTurnIndex: number; groupId: string | null } {
  if (newCombatants.length === 0) {
    return { combatants: existingCombatants, nextTurnIndex: currentTurnIndex, groupId: null };
  }

  const target = existingCombatants.find((c) => c.id === targetCombatantId);
  if (!target) {
    return {
      combatants: [...existingCombatants, ...newCombatants],
      nextTurnIndex: currentTurnIndex,
      groupId: null,
    };
  }

  const currentActiveId =
    isActive && currentTurnIndex >= 0 && currentTurnIndex < existingCombatants.length
      ? existingCombatants[currentTurnIndex]?.id
      : null;

  const groupId =
    target.initiativeGroupId ??
    `grp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

  const existingGroupMembers = target.initiativeGroupId
    ? existingCombatants.filter((c) => c.initiativeGroupId === target.initiativeGroupId)
    : [target];

  const isLocked = existingGroupMembers.some((member) => member.groupOrderLocked);
  const leadPlayer = existingGroupMembers.find((member) => member.type === 'player');
  const sharedInitiative = leadPlayer ? leadPlayer.initiative : target.initiative;

  const taggedExisting = existingGroupMembers.map((member) => ({
    ...member,
    initiative: sharedInitiative,
    initiativeGroupId: groupId,
  }));
  const taggedNew = newCombatants.map((member) => ({
    ...member,
    initiative: sharedInitiative,
    initiativeGroupId: groupId,
    groupOrderLocked: isLocked ? true : undefined,
  }));

  const combinedMembers = isLocked
    ? [...taggedExisting, ...taggedNew]
    : orderGroupMembers([...taggedExisting, ...taggedNew]);

  const existingGroupIdSet = new Set(existingGroupMembers.map((m) => m.id));
  const result: Combatant[] = [];
  let inserted = false;
  for (const combatant of existingCombatants) {
    if (existingGroupIdSet.has(combatant.id)) {
      if (!inserted) {
        result.push(...combinedMembers);
        inserted = true;
      }
      continue;
    }
    result.push(combatant);
  }
  if (!inserted) {
    result.push(...combinedMembers);
  }

  const nextTurnIndex = resolveTurnIndex(result, currentActiveId, currentTurnIndex, isActive);
  return { combatants: result, nextTurnIndex, groupId };
}

export function removeCombatantFromGroup(
  combatants: Combatant[],
  combatantId: string
): Combatant[] {
  const updated = combatants.map((combatant) =>
    combatant.id === combatantId
      ? { ...combatant, initiativeGroupId: undefined, groupOrderLocked: undefined }
      : combatant
  );
  return cleanupSingletonGroups(updated);
}

export function disbandInitiativeGroup(
  combatants: Combatant[],
  groupId: string
): Combatant[] {
  return combatants.map((combatant) =>
    combatant.initiativeGroupId === groupId
      ? { ...combatant, initiativeGroupId: undefined, groupOrderLocked: undefined }
      : combatant
  );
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
        cr: monster.cr || linkedTemplate?.cr,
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
