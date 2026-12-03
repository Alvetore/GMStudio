import { describe, expect, it, vi } from 'vitest';
import { Combatant, CreatureTemplate, Encounter } from '../types/combat';
import {
  createCombatantsFromEncounter,
  findNextTurn,
  findPrevTurn,
  getMaxExistingCombatantNumber,
  isCombatantEligibleForTurn,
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
