import { describe, expect, it } from 'vitest';
import { CreatureTemplate } from '../types/combat';
import { CatalogMonster } from '../types/bestiary';
import {
  addMonsterToEncounter,
  createQuickEncounter,
  updateEncounterMonsterCount,
} from './encounterBuilder';

const goblinTemplate: CreatureTemplate = {
  id: 'tpl-goblin',
  name: 'Гоблин-лучник',
  type: 'enemy',
  cr: '1/4',
  maxHp: 7,
  armorClass: 15,
  initiativeModifier: 2,
  tags: ['Гоблиноид'],
  notes: 'Стреляет из засады',
  actionsAndAttacks: 'Короткий лук: +4, 1d6+2',
  statblock: {
    size: 'Маленький',
    category: 'Гуманоид',
    speed: '30 футов',
  },
  createdAt: 1,
};

const catalogOgre: CatalogMonster = {
  id: '5e24-ogre',
  name: 'Огр',
  englishName: 'Ogre',
  edition: '5e24',
  cr: '2',
  crNum: 2,
  size: 'Большой',
  category: 'Великан',
  alignment: 'Хаотично-злой',
  maxHp: 68,
  hpFormula: '8d10+24',
  armorClass: 11,
  speed: '40 футов',
  initiativeModifier: -1,
  stats: { str: 19, dex: 8, con: 16, int: 5, wis: 7, cha: 7 },
  actions: [{ name: 'Палица', description: 'Атака: +6, 2к8 + 4 дробящего урона.' }],
  notes: 'Действия: Палица',
  sourceUrl: 'https://next.dnd.su/bestiary/21480-ogre/',
  sourceLabel: 'next.dnd.su (5e24)',
};

describe('encounterBuilder', () => {
  it('adds a template monster and increments count on repeated drops', () => {
    const empty = createQuickEncounter('Засада');
    const first = addMonsterToEncounter(empty, { kind: 'template', creature: goblinTemplate });

    expect(first.isIncrement).toBe(false);
    expect(first.encounter.monsters).toHaveLength(1);
    expect(first.encounter.monsters[0]).toMatchObject({
      templateId: 'tpl-goblin',
      name: 'Гоблин-лучник',
      cr: '1/4',
      count: 1,
      statblock: goblinTemplate.statblock,
    });

    const second = addMonsterToEncounter(first.encounter, {
      kind: 'template',
      creature: goblinTemplate,
    });
    expect(second.isIncrement).toBe(true);
    expect(second.monsterId).toBe(first.monsterId);
    expect(second.encounter.monsters).toHaveLength(1);
    expect(second.encounter.monsters[0].count).toBe(2);
  });

  it('converts catalog monsters with full statblock and CR into encounter monsters', () => {
    const empty = createQuickEncounter();
    const added = addMonsterToEncounter(empty, { kind: 'catalog', creature: catalogOgre });

    expect(added.encounter.monsters).toHaveLength(1);
    expect(added.encounter.monsters[0]).toMatchObject({
      catalogId: '5e24-ogre',
      name: 'Огр',
      cr: '2',
      maxHp: 68,
      armorClass: 11,
    });
    expect(added.encounter.monsters[0].statblock?.actions?.[0]?.name).toBe('Палица');
  });

  it('updates count and removes monster when count reaches zero', () => {
    const empty = createQuickEncounter();
    const first = addMonsterToEncounter(empty, { kind: 'template', creature: goblinTemplate });
    const inc = updateEncounterMonsterCount(first.encounter, first.monsterId, 2);
    expect(inc.monsters[0].count).toBe(3);

    const removed = updateEncounterMonsterCount(inc, first.monsterId, -3);
    expect(removed.monsters).toHaveLength(0);
  });
});
