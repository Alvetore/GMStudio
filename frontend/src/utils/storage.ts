import {
  CreatureTemplate,
  PartyMember,
  Encounter,
  ActiveCombatState,
  AppDataExport,
  SavedCondition,
} from '../types/combat';
import {
  DEFAULT_TEMPLATES,
  DEFAULT_PARTY,
  DEFAULT_ENCOUNTERS,
} from './defaultData';
import { validateImportData } from './importValidation';

export const STORAGE_KEYS = {
  TEMPLATES: 'dnd_init_templates_v1',
  PARTY: 'dnd_init_party_v1',
  ENCOUNTERS: 'dnd_init_encounters_v1',
  COMBAT: 'dnd_init_combat_v1',
  CUSTOM_CONDITIONS: 'dnd_init_custom_conditions_v1',
};

// Older demo templates stored tactical notes and attacks together. Split the
// untouched demo records once so existing users get the new notes/actions UI.
const LEGACY_DEFAULT_TEMPLATE_SPLITS: Record<
  string,
  { legacyNotes: string; notes: string; actionsAndAttacks: string }
> = {
  'tpl-goblin-archer': {
    legacyNotes:
      'Короткий лук: +4 к атаке, 1d6+2 урона. Проворный побег (бонусное действие на Отход или Засаду).',
    notes: 'Держится на дистанции и использует укрытие.',
    actionsAndAttacks:
      'Короткий лук: +4 к атаке, 1d6+2 урона.\nПроворный побег: бонусным действием Отход или Засада.',
  },
  'tpl-skeleton': {
    legacyNotes:
      'Короткий меч: +4 к атаке, 1d6+2 колющего. Уязвимость к дробящему урону, иммунитет к яду.',
    notes: 'Нежить. Уязвим к дробящему урону, иммунитет к яду.',
    actionsAndAttacks: 'Короткий меч: +4 к атаке, 1d6+2 колющего урона.',
  },
  'tpl-ogre': {
    legacyNotes:
      'Большая дубина: +6 к атаке, 2d8+4 дробящего урона. Размашистый удар по области.',
    notes: 'Атакует ближайшую цель, ломает укрытия.',
    actionsAndAttacks:
      'Большая дубина: +6 к атаке, 2d8+4 дробящего урона.\nРазмашистый удар по области.',
  },
  'tpl-guard-ally': {
    legacyNotes: 'Копье: +3 к атаке, 1d6+1 колющего. Стена щитов.',
    notes: 'Держит строй и защищает союзников.',
    actionsAndAttacks: 'Копье: +3 к атаке, 1d6+1 колющего урона.\nСтена щитов.',
  },
};

const DEFAULT_TEMPLATES_BY_ID = new Map(DEFAULT_TEMPLATES.map((template) => [template.id, template]));

function migrateLegacyTemplates(templates: CreatureTemplate[]): {
  templates: CreatureTemplate[];
  changed: boolean;
} {
  let changed = false;
  const migrated = templates.map((template) => {
    const split = LEGACY_DEFAULT_TEMPLATE_SPLITS[template.id];
    const defaultTpl = DEFAULT_TEMPLATES_BY_ID.get(template.id);
    if (!split || !defaultTpl || template.statblock) {
      return template;
    }

    const isUntouchedV10 = !template.actionsAndAttacks && template.notes === split.legacyNotes;
    const isUntouchedV11 =
      template.notes === split.notes && template.actionsAndAttacks === split.actionsAndAttacks;
    if (!isUntouchedV10 && !isUntouchedV11) {
      return template;
    }

    changed = true;
    return {
      ...template,
      name: defaultTpl.name,
      englishName: defaultTpl.englishName,
      edition: defaultTpl.edition,
      cr: defaultTpl.cr,
      maxHp: defaultTpl.maxHp,
      armorClass: defaultTpl.armorClass,
      initiativeModifier: defaultTpl.initiativeModifier,
      tags: [...defaultTpl.tags],
      notes: defaultTpl.notes,
      actionsAndAttacks: defaultTpl.actionsAndAttacks,
      statblock: cloneData(defaultTpl.statblock),
    };
  });
  return { templates: changed ? migrated : templates, changed };
}

function migrateLegacyEncounters(encounters: Encounter[]): {
  encounters: Encounter[];
  changed: boolean;
} {
  let changed = false;
  const migrated = encounters.map((encounter) => {
    if (encounter.id !== 'enc-sample-ambush') return encounter;
    let monstersChanged = false;
    const nextMonsters = encounter.monsters.map((monster) => {
      if (monster.statblock || !monster.templateId) return monster;
      const split = LEGACY_DEFAULT_TEMPLATE_SPLITS[monster.templateId];
      const defaultTpl = DEFAULT_TEMPLATES_BY_ID.get(monster.templateId);
      if (!split || !defaultTpl) return monster;

      const hasUntouchedLegacyActions =
        !monster.actionsAndAttacks || monster.actionsAndAttacks === split.actionsAndAttacks;
      if (!hasUntouchedLegacyActions) return monster;

      monstersChanged = true;
      return {
        ...monster,
        actionsAndAttacks: defaultTpl.actionsAndAttacks,
        statblock: cloneData(defaultTpl.statblock),
      };
    });

    if (!monstersChanged) return encounter;
    changed = true;
    return { ...encounter, monsters: nextMonsters };
  });

  return { encounters: changed ? migrated : encounters, changed };
}

// Failed writes remain part of the current session, including exports and
// custom conditions whose editor can unmount before the user makes a backup.
const unsaved = new Map<string, string>();

function safeParse<T>(key: string, fallback: T): T {
  try {
    const data = unsaved.get(key) ?? localStorage.getItem(key);
    return data ? (JSON.parse(data) as T) : fallback;
  } catch (err) {
    console.error(`Error loading key "${key}" from localStorage:`, err);
    return fallback;
  }
}

function safeSave<T>(key: string, data: T): boolean {
  let serialized: string | undefined;
  try {
    serialized = JSON.stringify(data);
    localStorage.setItem(key, serialized);
    unsaved.delete(key);
    return true;
  } catch (err) {
    if (serialized !== undefined) unsaved.set(key, serialized);
    console.error(`Error saving key "${key}" to localStorage:`, err);
    saveErrorListeners.forEach((handler) => handler(key, err));
    return false;
  }
}

type SaveErrorHandler = (key: string, error: unknown) => void;

const saveErrorListeners = new Set<SaveErrorHandler>();

/**
 * Subscribes to localStorage write failures (most commonly the ~5 MB quota).
 * Without this a full quota means saves silently stop while the user keeps
 * playing. Returns an unsubscribe function.
 */
export function onStorageSaveError(handler: SaveErrorHandler): () => void {
  saveErrorListeners.add(handler);
  return () => {
    saveErrorListeners.delete(handler);
  };
}

// Distinguishes "key never existed" from "user saved an empty array".
function hasStoredValue(key: string): boolean {
  try {
    return unsaved.has(key) || localStorage.getItem(key) !== null;
  } catch (err) {
    console.error(`Error reading key "${key}" from localStorage:`, err);
    return false;
  }
}

function cloneData<T>(data: T): T {
  return JSON.parse(JSON.stringify(data)) as T;
}

export const Storage = {
  getTemplates(): CreatureTemplate[] {
    if (!hasStoredValue(STORAGE_KEYS.TEMPLATES)) {
      const defaults = cloneData(DEFAULT_TEMPLATES);
      this.saveTemplates(defaults);
      return defaults;
    }
    const stored = safeParse<CreatureTemplate[]>(STORAGE_KEYS.TEMPLATES, []);
    const { templates, changed } = migrateLegacyTemplates(stored);
    if (changed) this.saveTemplates(templates);
    return templates;
  },

  saveTemplates(templates: CreatureTemplate[]): void {
    safeSave(STORAGE_KEYS.TEMPLATES, templates);
  },

  getParty(): PartyMember[] {
    if (!hasStoredValue(STORAGE_KEYS.PARTY)) {
      const defaults = cloneData(DEFAULT_PARTY);
      this.saveParty(defaults);
      return defaults;
    }
    return safeParse<PartyMember[]>(STORAGE_KEYS.PARTY, []);
  },

  saveParty(party: PartyMember[]): void {
    safeSave(STORAGE_KEYS.PARTY, party);
  },

  getEncounters(): Encounter[] {
    if (!hasStoredValue(STORAGE_KEYS.ENCOUNTERS)) {
      const defaults = cloneData(DEFAULT_ENCOUNTERS);
      this.saveEncounters(defaults);
      return defaults;
    }
    const stored = safeParse<Encounter[]>(STORAGE_KEYS.ENCOUNTERS, []);
    const { encounters, changed } = migrateLegacyEncounters(stored);
    if (changed) this.saveEncounters(encounters);
    return encounters;
  },

  saveEncounters(encounters: Encounter[]): void {
    safeSave(STORAGE_KEYS.ENCOUNTERS, encounters);
  },

  getCustomConditions(): SavedCondition[] {
    return safeParse<SavedCondition[]>(STORAGE_KEYS.CUSTOM_CONDITIONS, []);
  },

  saveCustomConditions(conditions: SavedCondition[]): void {
    safeSave(STORAGE_KEYS.CUSTOM_CONDITIONS, conditions);
  },

  getCombatState(): ActiveCombatState | null {
    return safeParse<ActiveCombatState | null>(STORAGE_KEYS.COMBAT, null);
  },

  saveCombatState(state: ActiveCombatState | null): void {
    safeSave(STORAGE_KEYS.COMBAT, state);
  },

  exportAll(): string {
    const exportData: AppDataExport = {
      version: 1,
      exportDate: new Date().toISOString(),
      templates: this.getTemplates(),
      party: this.getParty(),
      encounters: this.getEncounters(),
      customConditions: this.getCustomConditions(),
      // Include a cleared fight explicitly in the full snapshot.
      activeCombat: this.getCombatState(),
    };
    return JSON.stringify(exportData, null, 2);
  },

  importAll(jsonString: string): { success: boolean; error?: string } {
    try {
      const parsed = JSON.parse(jsonString) as unknown;
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        return { success: false, error: 'Неверный формат JSON файла' };
      }

      const hasKnownSection = ['templates', 'party', 'encounters', 'activeCombat', 'customConditions'].some(
        (key) => key in parsed
      );
      if (!hasKnownSection) {
        return {
          success: false,
          error: 'В файле нет ни одного известного раздела (templates, party, encounters, activeCombat, customConditions)',
        };
      }

      const errors = validateImportData(parsed);
      if (errors.length > 0) {
        const preview = errors.slice(0, 5).join('; ');
        const rest = errors.length > 5 ? `; и ещё ${errors.length - 5} ошибок` : '';
        return { success: false, error: `Файл не прошёл проверку: ${preview}${rest}` };
      }

      const data = parsed as Partial<AppDataExport> & { activeCombat?: unknown };

      // A backup is a full snapshot: sections missing from the file are
      // restored as empty instead of silently keeping data from the old save.
      const nextValues: Array<[string, string]> = [
        [STORAGE_KEYS.TEMPLATES, JSON.stringify(Array.isArray(data.templates) ? data.templates : [])],
        [STORAGE_KEYS.PARTY, JSON.stringify(Array.isArray(data.party) ? data.party : [])],
        [
          STORAGE_KEYS.ENCOUNTERS,
          JSON.stringify(Array.isArray(data.encounters) ? data.encounters : []),
        ],
        [
          STORAGE_KEYS.CUSTOM_CONDITIONS,
          JSON.stringify(Array.isArray(data.customConditions) ? data.customConditions : []),
        ],
        [STORAGE_KEYS.COMBAT, JSON.stringify(data.activeCombat ?? null)],
      ];

      const written: Array<[string, string | null]> = [];
      try {
        for (const [key, value] of nextValues) {
          const previous = localStorage.getItem(key);
          if (previous === value) continue;
          localStorage.setItem(key, value);
          written.push([key, previous]);
        }
      } catch (error: unknown) {
        // Reverse the successful writes so each intermediate snapshot fits
        // the same quota as it did on the way in.
        let incomplete = false;
        for (const [key, value] of written.reverse()) {
          try {
            if (value === null) localStorage.removeItem(key);
            else localStorage.setItem(key, value);
          } catch {
            incomplete = true;
            if (!unsaved.has(key)) unsaved.set(key, value ?? (key === STORAGE_KEYS.COMBAT ? 'null' : '[]'));
            console.error(`Failed to roll back localStorage key "${key}"`);
          }
        }
        return {
          success: false,
          error: `Не удалось сохранить данные: ${
            error instanceof Error ? error.message : 'ошибка localStorage'
          }` + (incomplete ? '. Не все исходные данные восстановлены. Скачайте резервную копию до перезагрузки.' : ''),
        };
      }

      unsaved.clear();
      return { success: true };
    } catch (e: unknown) {
      return { success: false, error: e instanceof Error ? e.message : 'Ошибка разбора JSON' };
    }
  },

  resetToDefaults() {
    return this.importAll(JSON.stringify({
      templates: DEFAULT_TEMPLATES,
      party: DEFAULT_PARTY,
      encounters: DEFAULT_ENCOUNTERS,
      activeCombat: null,
      customConditions: [],
    }));
  },
};
