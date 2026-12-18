import { CreatureTemplate, Encounter, EncounterMonster } from '../types/combat';
import { CatalogMonster } from '../types/bestiary';
import { convertCatalogMonsterToTemplate } from './catalogToTemplate';

export type EncounterDragSource =
  | { kind: 'template'; creature: CreatureTemplate }
  | { kind: 'catalog'; creature: CatalogMonster };

export function createQuickEncounter(title: string = 'Новый энкаунтер'): Encounter {
  const now = Date.now();
  return {
    id: `enc-${now}-${Math.random().toString(36).slice(2, 6)}`,
    title: title.trim() || 'Новый энкаунтер',
    description: '',
    tags: [],
    monsters: [],
    difficulty: 'medium',
    createdAt: now,
    updatedAt: now,
  };
}

function sourceToEncounterMonsterData(
  source: EncounterDragSource
): Omit<EncounterMonster, 'id' | 'count'> {
  if (source.kind === 'template') {
    const tpl = source.creature;
    return {
      templateId: tpl.id,
      catalogId: tpl.catalogId,
      cr: tpl.cr,
      name: tpl.name,
      type: tpl.type,
      maxHp: tpl.maxHp,
      armorClass: tpl.armorClass,
      initiativeModifier: tpl.initiativeModifier,
      notes: tpl.notes || undefined,
      actionsAndAttacks: tpl.actionsAndAttacks,
      statblock: tpl.statblock,
    };
  }

  const converted = convertCatalogMonsterToTemplate(source.creature);
  return {
    catalogId: converted.catalogId,
    cr: converted.cr,
    name: converted.name,
    type: converted.type,
    maxHp: converted.maxHp,
    armorClass: converted.armorClass,
    initiativeModifier: converted.initiativeModifier,
    actionsAndAttacks: converted.actionsAndAttacks,
    statblock: converted.statblock,
  };
}

/**
 * Adds a template or catalog monster into an encounter.
 * If an equivalent monster already exists in the encounter, increments its count.
 */
export function addMonsterToEncounter(
  encounter: Encounter,
  source: EncounterDragSource
): { encounter: Encounter; monsterId: string; isIncrement: boolean } {
  const data = sourceToEncounterMonsterData(source);
  const normalizedName = data.name.trim().toLowerCase();

  const existingIndex = encounter.monsters.findIndex((monster) => {
    if (data.templateId && monster.templateId) {
      return monster.templateId === data.templateId;
    }
    if (data.catalogId && monster.catalogId) {
      return monster.catalogId === data.catalogId;
    }
    return (
      monster.name.trim().toLowerCase() === normalizedName &&
      monster.maxHp === data.maxHp &&
      String(monster.armorClass) === String(data.armorClass)
    );
  });

  const now = Date.now();

  if (existingIndex !== -1) {
    const existing = encounter.monsters[existingIndex];
    const updatedMonsters = encounter.monsters.map((monster, index) =>
      index === existingIndex ? { ...monster, count: monster.count + 1 } : monster
    );
    return {
      encounter: {
        ...encounter,
        monsters: updatedMonsters,
        updatedAt: now,
      },
      monsterId: existing.id,
      isIncrement: true,
    };
  }

  const newMonster: EncounterMonster = {
    id: `enc-m-${now}-${Math.random().toString(36).slice(2, 6)}`,
    count: 1,
    ...data,
  };

  return {
    encounter: {
      ...encounter,
      monsters: [...encounter.monsters, newMonster],
      updatedAt: now,
    },
    monsterId: newMonster.id,
    isIncrement: false,
  };
}

export function updateEncounterMonsterCount(
  encounter: Encounter,
  monsterId: string,
  delta: number
): Encounter {
  const updatedMonsters = encounter.monsters
    .map((monster) =>
      monster.id === monsterId ? { ...monster, count: monster.count + delta } : monster
    )
    .filter((monster) => monster.count > 0);

  return {
    ...encounter,
    monsters: updatedMonsters,
    updatedAt: Date.now(),
  };
}
