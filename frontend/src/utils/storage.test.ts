import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Storage as AppStorage, onStorageSaveError } from './storage';
import { ActiveCombatState, CreatureTemplate, Encounter, PartyMember, SavedCondition } from '../types/combat';

let store: Map<string, string>;
let failOnKey: string | null = null;

beforeEach(() => {
  store = new Map();
  failOnKey = null;
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => (store.has(key) ? store.get(key)! : null),
    setItem: (key: string, value: string) => {
      if (failOnKey === key) throw new Error('QuotaExceededError');
      store.set(key, String(value));
    },
    removeItem: (key: string) => store.delete(key),
    clear: () => store.clear(),
    key: (index: number) => Array.from(store.keys())[index] ?? null,
    get length() {
      return store.size;
    },
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

const template: CreatureTemplate = {
  id: 'tpl-1',
  name: 'Гоблин',
  englishName: 'Goblin',
  type: 'enemy',
  maxHp: 7,
  armorClass: 15,
  initiativeModifier: 2,
  tags: ['Гоблиноид'],
  notes: 'Скимитар',
  cr: '1/4',
  edition: '5e14',
  sourceUrl: 'https://5e14.dnd.su/bestiary/4-goblin/',
  sourceLabel: '5e14.dnd.su (5e14)',
  createdAt: 1,
};

const partyMember: PartyMember = {
  id: 'hero-1',
  name: 'Герой',
  playerName: 'Игрок',
  maxHp: 20,
  currentHp: 12,
  armorClass: 16,
  initiativeModifier: 1,
};

const encounter: Encounter = {
  id: 'enc-1',
  title: 'Засада',
  tags: ['Лес'],
  createdAt: 1,
  updatedAt: 2,
  monsters: [
    {
      id: 'em-1',
      name: 'Гоблин',
      type: 'enemy',
      count: 2,
      maxHp: 7,
      armorClass: 15,
      initiativeModifier: 2,
    },
  ],
};

const combatState: ActiveCombatState = {
  isActive: true,
  round: 2,
  currentTurnIndex: 0,
  diceSystem: 'd20',
  combatants: [
    {
      id: 'c-1',
      name: 'Гоблин',
      type: 'enemy',
      initiative: 15,
      initiativeModifier: 2,
      hp: { current: 7, max: 7, temp: 0 },
      armorClass: 15,
      conditions: [
        { id: 'cond-1', name: 'Отравлен', roundsRemaining: 2, color: 'green' },
      ],
      notes: '',
      isDefeated: false,
      isDelayed: false,
    },
  ],
  log: [
    {
      id: 'log-1',
      timestamp: '2026-01-01T00:00:00.000Z',
      round: 2,
      message: 'Бой начался',
      type: 'system',
    },
  ],
  turnHistory: [],
};

const savedCondition: SavedCondition = {
  id: 'saved-1',
  name: 'Горит (1d4 огня)',
  color: '#ef4444',
  icon: '🔥',
  defaultDuration: 2,
  notes: '1d4 огня в начале хода',
  createdAt: 1,
  updatedAt: 2,
};

function seedFullData() {
  AppStorage.saveTemplates([template]);
  AppStorage.saveParty([partyMember]);
  AppStorage.saveEncounters([encounter]);
  AppStorage.saveCombatState(combatState);
  AppStorage.saveCustomConditions([savedCondition]);
}

describe('Storage defaults', () => {
  it('seeds demo data when the key does not exist', () => {
    expect(AppStorage.getTemplates()).toHaveLength(4);
    expect(AppStorage.getParty()).toHaveLength(4);
    expect(AppStorage.getEncounters()).toHaveLength(1);
    expect(store.has('dnd_init_templates_v1')).toBe(true);
  });

  it('splits legacy notes and actions for untouched demo templates', () => {
    store.set(
      'dnd_init_templates_v1',
      JSON.stringify([
        {
          ...template,
          id: 'tpl-goblin-archer',
          name: 'Гоблин-лучник',
          notes:
            'Короткий лук: +4 к атаке, 1d6+2 урона. Проворный побег (бонусное действие на Отход или Засаду).',
        },
      ])
    );

    const [migrated] = AppStorage.getTemplates();
    expect(migrated.notes).toBe('Держится на дистанции и использует укрытие.');
    expect(migrated.actionsAndAttacks).toContain('Короткий лук');
    expect(migrated.statblock?.stats?.dex).toBe(14);
    expect(migrated.englishName).toBe('Goblin');
    expect(migrated.cr).toBe('1/4');
    expect(AppStorage.getTemplates()[0].actionsAndAttacks).toContain('Проворный побег');
  });

  it('backfills statblocks on untouched v1.1 demo templates and demo encounter without clobbering edited encounters', () => {
    store.set(
      'dnd_init_templates_v1',
      JSON.stringify([
        {
          ...template,
          id: 'tpl-goblin-archer',
          name: 'Гоблин-лучник',
          notes: 'Держится на дистанции и использует укрытие.',
          actionsAndAttacks:
            'Короткий лук: +4 к атаке, 1d6+2 урона.\nПроворный побег: бонусным действием Отход или Засада.',
        },
      ])
    );
    store.set(
      'dnd_init_encounters_v1',
      JSON.stringify([
        {
          id: 'enc-sample-ambush',
          title: 'Засада на заброшенном тракте',
          description: 'Описание',
          tags: [],
          difficulty: 'medium',
          createdAt: 1,
          updatedAt: 1,
          monsters: [
            {
              id: 'enc-m-1',
              templateId: 'tpl-goblin-archer',
              name: 'Гоблин-лучник',
              type: 'enemy',
              count: 3,
              maxHp: 7,
              armorClass: 15,
              initiativeModifier: 2,
              notes: 'Сидят на уступах в укрытии (+2 к КД).',
              actionsAndAttacks:
                'Короткий лук: +4 к атаке, 1d6+2 урона.\nПроворный побег: бонусным действием Отход или Засада.',
            },
            {
              id: 'enc-m-2',
              templateId: 'tpl-ogre',
              name: 'Огр-крушитель',
              type: 'enemy',
              count: 1,
              maxHp: 59,
              armorClass: 11,
              initiativeModifier: -1,
              notes: 'Выходит из леса.',
              actionsAndAttacks: 'Свои кастомные действия огра',
            },
          ],
        },
      ])
    );

    const [migratedTpl] = AppStorage.getTemplates();
    expect(migratedTpl.statblock?.alignment).toBe('Нейтрально-злой');
    expect(migratedTpl.statblock?.actions?.length).toBeGreaterThanOrEqual(2);

    const [migratedEncounter] = AppStorage.getEncounters();
    expect(migratedEncounter.monsters[0].statblock?.skills).toBe('Скрытность +6');
    expect(migratedEncounter.monsters[1].statblock).toBeUndefined();
    expect(migratedEncounter.monsters[1].actionsAndAttacks).toBe('Свои кастомные действия огра');
  });

  it('does not overwrite a demo template whose notes were edited', () => {
    store.set(
      'dnd_init_templates_v1',
      JSON.stringify([
        {
          ...template,
          id: 'tpl-goblin-archer',
          name: 'Гоблин-лучник',
          notes: 'Моя заметка',
        },
      ])
    );

    expect(AppStorage.getTemplates()[0].notes).toBe('Моя заметка');
    expect(AppStorage.getTemplates()[0].actionsAndAttacks).toBeUndefined();
  });

  it('keeps empty arrays instead of restoring demo data', () => {
    AppStorage.getTemplates();
    AppStorage.getParty();
    AppStorage.getEncounters();

    AppStorage.saveTemplates([]);
    AppStorage.saveParty([]);
    AppStorage.saveEncounters([]);

    expect(AppStorage.getTemplates()).toEqual([]);
    expect(AppStorage.getParty()).toEqual([]);
    expect(AppStorage.getEncounters()).toEqual([]);
  });
});

describe('Storage.exportAll', () => {
  it('exports every section and an explicit null combat state', () => {
    AppStorage.saveTemplates([]);
    AppStorage.saveParty([]);
    AppStorage.saveEncounters([]);
    AppStorage.saveCombatState(null);
    AppStorage.saveCustomConditions([]);

    const exported = JSON.parse(AppStorage.exportAll());

    expect(exported.version).toBe(1);
    expect(exported.exportDate).toEqual(expect.any(String));
    expect(exported.templates).toEqual([]);
    expect(exported.party).toEqual([]);
    expect(exported.encounters).toEqual([]);
    expect(exported.customConditions).toEqual([]);
    expect(exported).toHaveProperty('activeCombat', null);
  });

  it('round-trips all data without loss', () => {
    seedFullData();
    const backup = AppStorage.exportAll();

    store.clear();
    expect(AppStorage.importAll(backup)).toEqual({ success: true });

    expect(AppStorage.getTemplates()).toEqual([template]);
    expect(AppStorage.getParty()).toEqual([partyMember]);
    expect(AppStorage.getEncounters()).toEqual([encounter]);
    expect(AppStorage.getCombatState()).toEqual(combatState);
    expect(AppStorage.getCustomConditions()).toEqual([savedCondition]);
  });
});

describe('Storage.importAll', () => {
  it('imports an empty template list without reseeding it', () => {
    expect(AppStorage.importAll(JSON.stringify({ templates: [] }))).toEqual({ success: true });
    expect(AppStorage.getTemplates()).toEqual([]);
  });

  it('replaces all sections and clears combat when the file omits them', () => {
    seedFullData();

    expect(AppStorage.importAll(JSON.stringify({ templates: [] }))).toEqual({ success: true });

    expect(AppStorage.getTemplates()).toEqual([]);
    expect(AppStorage.getParty()).toEqual([]);
    expect(AppStorage.getEncounters()).toEqual([]);
    expect(AppStorage.getCustomConditions()).toEqual([]);
    expect(AppStorage.getCombatState()).toBeNull();
  });

  it('rejects malformed data before writing anything', () => {
    const result = AppStorage.importAll(JSON.stringify({ templates: [{}] }));

    expect(result.success).toBe(false);
    expect(result.error).toContain('templates[0].id');
    expect(store.size).toBe(0);
  });

  it('rolls back all sections when localStorage rejects a write', () => {
    seedFullData();
    failOnKey = 'dnd_init_encounters_v1';

    const result = AppStorage.importAll(JSON.stringify({ templates: [] }));

    expect(result.success).toBe(false);
    expect(result.error).toContain('QuotaExceededError');
    expect(AppStorage.getTemplates()).toEqual([template]);
    expect(AppStorage.getParty()).toEqual([partyMember]);
    expect(AppStorage.getEncounters()).toEqual([encounter]);
    expect(AppStorage.getCombatState()).toEqual(combatState);
    expect(AppStorage.getCustomConditions()).toEqual([savedCondition]);
  });

  it('rejects a file with no known sections', () => {
    const result = AppStorage.importAll(JSON.stringify({ hello: 'world' }));
    expect(result.success).toBe(false);
    expect(result.error).toContain('нет ни одного известного раздела');
  });

  it('unwinds successful writes in reverse under a shared quota', () => {
    seedFullData();
    AppStorage.saveTemplates([{...template, notes: 't'.repeat(22000)}]);
    const previous = new Map(store);
    const original = localStorage.setItem;
    vi.spyOn(localStorage, 'setItem').mockImplementation((key, value) => {
      const next = new Map(store).set(key, value);
      if ([...next.values()].reduce((size, item) => size + item.length, 0) > 30000) {
        throw new Error('QuotaExceededError');
      }
      original(key, value);
    });
    const result = AppStorage.importAll(JSON.stringify({
      templates: [], party: [{...partyMember, notes: 'p'.repeat(21000)}],
      encounters: [{...encounter, description: 'e'.repeat(21000)}],
    }));
    expect(result.error).toContain('QuotaExceededError');
    expect(store).toEqual(previous);
  });

  it('uses the same rollback for a failed reset and can retry', () => {
    seedFullData();
    const previous = new Map(store);
    failOnKey = 'dnd_init_party_v1';
    expect(AppStorage.resetToDefaults().error).toContain('QuotaExceededError');
    expect(store).toEqual(previous);
    failOnKey = null;
    expect(AppStorage.resetToDefaults()).toEqual({ success: true });
    expect(AppStorage.getCombatState()).toBeNull();
    expect(AppStorage.getParty()).not.toEqual([partyMember]);
  });

  it('backs up unsaved changes until a successful import replaces them', () => {
    seedFullData();
    const old = AppStorage.exportAll();
    failOnKey = 'dnd_init_party_v1';
    AppStorage.saveParty([{...partyMember, currentHp: 2}]);
    failOnKey = 'dnd_init_custom_conditions_v1';
    AppStorage.saveCustomConditions([]);
    const backup = AppStorage.exportAll();
    expect(JSON.parse(backup).party[0].currentHp).toBe(2);
    expect(JSON.parse(backup).customConditions).toEqual([]);
    failOnKey = null;
    expect(AppStorage.importAll(old).success).toBe(true);
    expect(AppStorage.getParty()).toEqual([partyMember]);
    store.clear();
    expect(AppStorage.importAll(backup).success).toBe(true);
    expect(AppStorage.getParty()[0].currentHp).toBe(2);
  });

  it('clears combat when activeCombat is explicitly null', () => {
    AppStorage.saveCombatState(combatState);

    expect(AppStorage.importAll(JSON.stringify({ activeCombat: null }))).toEqual({
      success: true,
    });
    expect(AppStorage.getCombatState()).toBeNull();
  });
});

describe('onStorageSaveError', () => {
  it('notifies subscribers when a regular save fails and supports unsubscribe', () => {
    const handler = vi.fn();
    const unsubscribe = onStorageSaveError(handler);

    failOnKey = 'dnd_init_templates_v1';
    AppStorage.saveTemplates([template]);

    expect(handler).toHaveBeenCalledTimes(1);
    expect(handler).toHaveBeenCalledWith('dnd_init_templates_v1', expect.any(Error));

    unsubscribe();
    AppStorage.saveTemplates([template]);
    expect(handler).toHaveBeenCalledTimes(1);
    failOnKey = null;
    AppStorage.saveTemplates([]);
  });
});
