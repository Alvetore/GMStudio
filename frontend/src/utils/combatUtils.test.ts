import { describe, expect, it, vi } from 'vitest';
import { Combatant, CreatureTemplate, Encounter } from '../types/combat';
import {
  attachNewCombatantsToGroup,
  createCombatantsFromEncounter,
  disbandInitiativeGroup,
  findNextTurn,
  findPrevTurn,
  getMaxExistingCombatantNumber,
  isCombatantEligibleForTurn,
  isCombatantsSortedByInitiative,
  mergeCombatantsIntoGroup,
  parseCrValue,
  removeCombatantFromGroup,
  setCombatantInitiative,
  sortCombatantsForPreparation,
  sortCombatantsPreservingTurn,
} from './combatUtils';

function combatant(overrides: Partial<Combatant> & Pick<Combatant, 'id' | 'name'>): Combatant {
  return {
    type: 'enemy',
    initiative: 10,
    initiativeModifier: 0,
    hp: { current: 10, max: 10, temp: 0 },
    armorClass: 10,
    conditions: [],
    notes: '',
    isDefeated: false,
    isDelayed: false,
    ...overrides,
  };
}

describe('sortCombatantsPreservingTurn', () => {
  it('sorts by initiative, then modifier, then name', () => {
    const combatants = [
      combatant({ id: 'a', name: 'Бета', initiative: 15, initiativeModifier: 1 }),
      combatant({ id: 'b', name: 'Альфа', initiative: 15, initiativeModifier: 1 }),
      combatant({ id: 'c', name: 'Гамма', initiative: 15, initiativeModifier: 3 }),
      combatant({ id: 'd', name: 'Дельта', initiative: 20 }),
    ];

    const result = sortCombatantsPreservingTurn(combatants, 0, false);

    expect(result.sortedCombatants.map((item) => item.id)).toEqual(['d', 'c', 'b', 'a']);
    expect(result.nextTurnIndex).toBe(0);
  });

  it('preserves the active combatant when adding a higher-initiative participant', () => {
    const active = combatant({ id: 'active', name: 'Активный', initiative: 10 });
    const other = combatant({ id: 'other', name: 'Другой', initiative: 5 });
    const newcomer = combatant({ id: 'new', name: 'Новый', initiative: 30 });

    const result = sortCombatantsPreservingTurn([active, other, newcomer], 0, true);

    expect(result.sortedCombatants.map((item) => item.id)).toEqual(['new', 'active', 'other']);
    expect(result.nextTurnIndex).toBe(1);
  });
});

describe('findNextTurn', () => {
  it('skips defeated NPCs', () => {
    const combatants = [
      combatant({ id: 'current', name: 'Текущий' }),
      combatant({ id: 'dead', name: 'Мёртвый', isDefeated: true }),
      combatant({ id: 'alive', name: 'Живой' }),
    ];

    expect(findNextTurn(combatants, 0)).toEqual({ index: 2, roundIncrement: 0 });
  });

  it('keeps defeated players in the rotation', () => {
    const player = combatant({
      id: 'player',
      name: 'Игрок',
      type: 'player',
      isDefeated: true,
    });

    expect(isCombatantEligibleForTurn(player)).toBe(true);
    expect(findNextTurn([player], 0)).toEqual({ index: 0, roundIncrement: 1 });
  });

  it('increments the round when wrapping', () => {
    const combatants = [
      combatant({ id: 'a', name: 'A' }),
      combatant({ id: 'b', name: 'B' }),
    ];

    expect(findNextTurn(combatants, 1)).toEqual({ index: 0, roundIncrement: 1 });
  });

  it('returns null when nobody can act', () => {
    const combatants = [
      combatant({ id: 'a', name: 'A', isDefeated: true }),
      combatant({ id: 'b', name: 'B', isDefeated: true }),
    ];

    expect(findNextTurn(combatants, 0)).toBeNull();
  });
});

describe('findPrevTurn', () => {
  it('skips defeated NPCs and refuses to wrap before round 1', () => {
    const combatants = [
      combatant({ id: 'a', name: 'A' }),
      combatant({ id: 'dead', name: 'Dead', isDefeated: true }),
      combatant({ id: 'b', name: 'B' }),
    ];

    expect(findPrevTurn(combatants, 2, 1)).toEqual({ index: 0, round: 1 });
    expect(findPrevTurn(combatants, 0, 1)).toBeNull();
    expect(findPrevTurn(combatants, 0, 2)).toEqual({ index: 2, round: 1 });
  });
});

describe('getMaxExistingCombatantNumber & createCombatantsFromEncounter', () => {
  it('numbers reinforcements after existing combatants and propagates template statblock fields', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.5);
    const tpl: CreatureTemplate = {
      id: 'tpl-goblin',
      catalogId: '5e14-goblin',
      name: 'Гоблин',
      type: 'enemy',
      maxHp: 7,
      armorClass: '15 (кожаный)',
      initiativeModifier: 2,
      tags: [],
      notes: '',
      sourceUrl: 'https://5e14.dnd.su/bestiary/4-goblin/',
      statblock: { speed: '30 футов' },
      createdAt: 1,
    };
    const encounter: Encounter = {
      id: 'enc-1',
      title: 'Тест',
      tags: [],
      createdAt: 1,
      updatedAt: 1,
      monsters: [
        {
          id: 'em-1',
          templateId: 'tpl-goblin',
          name: 'Гоблин',
          type: 'enemy',
          count: 2,
          maxHp: 7,
          armorClass: '15 (кожаный)',
          initiativeModifier: 2,
        },
      ],
    };
    const existing = [combatant({ id: 'e-1', name: 'Гоблин' })];

    expect(getMaxExistingCombatantNumber(existing, 'Гоблин')).toBe(1);
    const created = createCombatantsFromEncounter(encounter, [tpl], 'd20', existing, 'test');

    expect(created.map((c) => c.name)).toEqual(['Гоблин 2', 'Гоблин 3']);
    expect(created[0].statblock).toEqual({ speed: '30 футов' });
    expect(created[0].catalogId).toBe('5e14-goblin');
    expect(created[0].sourceUrl).toBe('https://5e14.dnd.su/bestiary/4-goblin/');
    expect(created[0].armorClass).toBe('15 (кожаный)');
  });
});

describe('parseCrValue and sortCombatantsForPreparation', () => {
  it('parses fractional and whole CR values accurately', () => {
    expect(parseCrValue('1/8')).toBe(0.125);
    expect(parseCrValue('1/4')).toBe(0.25);
    expect(parseCrValue('1/2')).toBe(0.5);
    expect(parseCrValue('0')).toBe(0);
    expect(parseCrValue('CR 15')).toBe(15);
    expect(parseCrValue('—')).toBeNull();
    expect(parseCrValue(undefined)).toBeNull();
  });

  it('orders players first, then monsters from highest CR to lowest CR', () => {
    const goblin = combatant({ id: 'goblin', name: 'Гоблин', cr: '1/4', initiative: 20 });
    const ogre = combatant({ id: 'ogre', name: 'Огр', cr: '2', initiative: 5 });
    const guard = combatant({ id: 'guard', name: 'Стражник', cr: '1/8', initiative: 18 });
    const unknown = combatant({ id: 'unknown', name: 'Ловушка', type: 'hazard', initiative: 25 });
    const hero1 = combatant({ id: 'h1', name: 'Торин', type: 'player', initiative: 2 });
    const hero2 = combatant({ id: 'h2', name: 'Элиас', type: 'player', initiative: 19 });

    const ordered = sortCombatantsForPreparation([goblin, hero1, ogre, unknown, hero2, guard]);

    expect(ordered.map((c) => c.id)).toEqual(['h1', 'h2', 'ogre', 'goblin', 'guard', 'unknown']);
  });
});

describe('initiative groups', () => {
  it('keeps grouped combatants contiguous, puts players first by default, and respects manual lock', () => {
    const enemyHigh = combatant({ id: 'e-hi', name: 'Босс', initiative: 20 });
    const summon = combatant({
      id: 'wolf',
      name: 'Волк',
      type: 'ally',
      initiative: 14,
      initiativeGroupId: 'g1',
    });
    const player = combatant({
      id: 'hero',
      name: 'Друид',
      type: 'player',
      initiative: 14,
      initiativeGroupId: 'g1',
    });
    const enemyLow = combatant({ id: 'e-lo', name: 'Гоблин', initiative: 8 });

    // Default unlocked group: player is moved ahead of summon
    const unlocked = sortCombatantsPreservingTurn([enemyLow, summon, enemyHigh, player], 0, false);
    expect(unlocked.sortedCombatants.map((c) => c.id)).toEqual(['e-hi', 'hero', 'wolf', 'e-lo']);

    // Locked group (DM manually swapped them): summon stays ahead of player
    const locked = sortCombatantsPreservingTurn(
      [
        enemyLow,
        { ...summon, groupOrderLocked: true },
        enemyHigh,
        { ...player, groupOrderLocked: true },
      ],
      0,
      false
    );
    expect(locked.sortedCombatants.map((c) => c.id)).toEqual(['e-hi', 'wolf', 'hero', 'e-lo']);
  });

  it('merges combatants into a group adopting player initiative and placing player first', () => {
    const hero = combatant({ id: 'hero', name: 'Ваэлин', type: 'player', initiative: 16 });
    const goblin = combatant({ id: 'gob', name: 'Гоблин', initiative: 12 });
    const imp = combatant({ id: 'imp', name: 'Бес', type: 'ally', initiative: 9 });

    const merged = mergeCombatantsIntoGroup([goblin, imp, hero], 'imp', ['hero'], 0, false);
    expect(merged.combatants.map((c) => c.id)).toEqual(['gob', 'hero', 'imp']);
    expect(merged.combatants[1].initiativeGroupId).toBeTruthy();
    expect(merged.combatants[1].initiativeGroupId).toBe(merged.combatants[2].initiativeGroupId);
    expect(merged.combatants[2].initiative).toBe(16);
  });

  it('attaches newly summoned creatures right after a hero with the hero initiative', () => {
    const hero = combatant({ id: 'hero', name: 'Мира', type: 'player', initiative: 15 });
    const ogre = combatant({ id: 'ogre', name: 'Огр', initiative: 10 });
    const weapon = combatant({ id: 'sw', name: 'Духовное оружие', type: 'ally', initiative: 1 });

    const attached = attachNewCombatantsToGroup([hero, ogre], [weapon], 'hero', 0, true);
    expect(attached.combatants.map((c) => c.id)).toEqual(['hero', 'sw', 'ogre']);
    expect(attached.combatants[1].initiative).toBe(15);
    expect(attached.combatants[0].initiativeGroupId).toBe(attached.combatants[1].initiativeGroupId);
  });

  it('syncs initiative across group members and cleans up groups on remove/disband', () => {
    const a = combatant({ id: 'a', name: 'Гоблин 1', initiative: 10, initiativeGroupId: 'g1' });
    const b = combatant({ id: 'b', name: 'Гоблин 2', initiative: 10, initiativeGroupId: 'g1' });
    const c = combatant({ id: 'c', name: 'Огр', initiative: 15 });

    const updated = setCombatantInitiative([c, a, b], 'b', 22);
    expect(updated.find((item) => item.id === 'a')?.initiative).toBe(22);
    expect(updated.find((item) => item.id === 'b')?.initiative).toBe(22);
    expect(isCombatantsSortedByInitiative(updated)).toBe(false);

    const afterRemove = removeCombatantFromGroup(updated, 'a');
    expect(afterRemove.every((item) => item.initiativeGroupId === undefined)).toBe(true);

    const afterDisband = disbandInitiativeGroup(updated, 'g1');
    expect(afterDisband.every((item) => item.initiativeGroupId === undefined)).toBe(true);
  });
});
