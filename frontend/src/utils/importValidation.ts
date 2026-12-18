const CREATURE_TYPES = ['enemy', 'player', 'ally', 'neutral', 'hazard'];
const DICE_SYSTEMS = ['d20', 'd10', '2d6', '3d6', 'manual'];
const LOG_TYPES = ['damage', 'heal', 'turn', 'round', 'condition', 'system', 'roll'];
const DIFFICULTIES = ['easy', 'medium', 'hard', 'deadly', 'custom'];
const EDITIONS = ['5e14', '5e24', 'custom'];

type JsonObject = Record<string, unknown>;

function isObject(value: unknown): value is JsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isString(value: unknown): value is string {
  return typeof value === 'string';
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every(isString);
}

function isArmorClass(value: unknown): value is string | number {
  return isString(value) || isFiniteNumber(value);
}

function pushError(errors: string[], path: string, message: string): void {
  errors.push(`${path}: ${message}`);
}

function requireString(value: unknown, path: string, errors: string[]): void {
  if (!isString(value)) pushError(errors, path, 'ожидалась строка');
}

function optionalString(value: unknown, path: string, errors: string[]): void {
  if (value !== undefined && !isString(value)) pushError(errors, path, 'ожидалась строка');
}

function validateStatblockEntries(value: unknown, path: string, errors: string[]): void {
  if (!Array.isArray(value)) {
    pushError(errors, path, 'ожидался массив');
    return;
  }
  value.forEach((entry, index) => {
    const entryPath = `${path}[${index}]`;
    if (!isObject(entry)) {
      pushError(errors, entryPath, 'ожидался объект');
      return;
    }
    requireString(entry.name, `${entryPath}.name`, errors);
    requireString(entry.description, `${entryPath}.description`, errors);
  });
}

function validateStatblock(value: unknown, path: string, errors: string[]): void {
  if (!isObject(value)) {
    pushError(errors, path, 'ожидался объект');
    return;
  }

  const optionalStrings = [
    'size',
    'category',
    'alignment',
    'hpFormula',
    'acNote',
    'speed',
    'savingThrows',
    'skills',
    'damageVulnerabilities',
    'damageResistances',
    'damageImmunities',
    'conditionImmunities',
    'senses',
    'languages',
  ];
  for (const key of optionalStrings) {
    optionalString(value[key], `${path}.${key}`, errors);
  }

  if (value.stats !== undefined) {
    if (!isObject(value.stats)) {
      pushError(errors, `${path}.stats`, 'ожидался объект');
    } else {
      for (const stat of ['str', 'dex', 'con', 'int', 'wis', 'cha']) {
        if (!isFiniteNumber(value.stats[stat])) {
          pushError(errors, `${path}.stats.${stat}`, 'ожидалось число');
        }
      }
    }
  }

  for (const section of ['traits', 'actions', 'bonusActions', 'reactions', 'legendaryActions']) {
    if (value[section] !== undefined) {
      validateStatblockEntries(value[section], `${path}.${section}`, errors);
    }
  }
}

function validateTemplates(value: unknown, errors: string[]): void {
  if (!Array.isArray(value)) {
    pushError(errors, 'templates', 'ожидался массив');
    return;
  }

  value.forEach((item, index) => {
    const path = `templates[${index}]`;
    if (!isObject(item)) {
      pushError(errors, path, 'ожидался объект');
      return;
    }

    requireString(item.id, `${path}.id`, errors);
    requireString(item.name, `${path}.name`, errors);
    requireString(item.notes, `${path}.notes`, errors);
    if (!CREATURE_TYPES.includes(item.type as string)) {
      pushError(errors, `${path}.type`, 'недопустимый тип существа');
    }
    if (!isFiniteNumber(item.maxHp) || item.maxHp <= 0) {
      pushError(errors, `${path}.maxHp`, 'ожидалось положительное число');
    }
    if (!isArmorClass(item.armorClass)) {
      pushError(errors, `${path}.armorClass`, 'ожидалась строка или число');
    }
    if (!isFiniteNumber(item.initiativeModifier)) {
      pushError(errors, `${path}.initiativeModifier`, 'ожидалось число');
    }
    if (!isStringArray(item.tags)) {
      pushError(errors, `${path}.tags`, 'ожидался массив строк');
    }
    if (!isFiniteNumber(item.createdAt)) {
      pushError(errors, `${path}.createdAt`, 'ожидалось число');
    }
    optionalString(item.catalogId, `${path}.catalogId`, errors);
    optionalString(item.englishName, `${path}.englishName`, errors);
    optionalString(item.cr, `${path}.cr`, errors);
    optionalString(item.actionsAndAttacks, `${path}.actionsAndAttacks`, errors);
    if (item.statblock !== undefined) {
      validateStatblock(item.statblock, `${path}.statblock`, errors);
    }
    optionalString(item.sourceUrl, `${path}.sourceUrl`, errors);
    if (
      isString(item.sourceUrl) &&
      item.sourceUrl.trim() !== '' &&
      !/^https?:\/\//i.test(item.sourceUrl)
    ) {
      pushError(errors, `${path}.sourceUrl`, 'ожидалась http(s)-ссылка');
    }
    optionalString(item.sourceLabel, `${path}.sourceLabel`, errors);
    if (item.notesVisibleByDefault !== undefined && typeof item.notesVisibleByDefault !== 'boolean') {
      pushError(errors, `${path}.notesVisibleByDefault`, 'ожидалось boolean');
    }
    if (item.edition !== undefined && !EDITIONS.includes(item.edition as string)) {
      pushError(errors, `${path}.edition`, 'недопустимое издание');
    }
  });
}

function validateParty(value: unknown, errors: string[]): void {
  if (!Array.isArray(value)) {
    pushError(errors, 'party', 'ожидался массив');
    return;
  }

  value.forEach((item, index) => {
    const path = `party[${index}]`;
    if (!isObject(item)) {
      pushError(errors, path, 'ожидался объект');
      return;
    }

    requireString(item.id, `${path}.id`, errors);
    requireString(item.name, `${path}.name`, errors);
    if (!isFiniteNumber(item.maxHp) || item.maxHp <= 0) {
      pushError(errors, `${path}.maxHp`, 'ожидалось положительное число');
    }
    if (!isFiniteNumber(item.currentHp) || item.currentHp < 0) {
      pushError(errors, `${path}.currentHp`, 'ожидалось неотрицательное число');
    }
    if (!isArmorClass(item.armorClass)) {
      pushError(errors, `${path}.armorClass`, 'ожидалась строка или число');
    }
    if (!isFiniteNumber(item.initiativeModifier)) {
      pushError(errors, `${path}.initiativeModifier`, 'ожидалось число');
    }
    optionalString(item.playerName, `${path}.playerName`, errors);
    optionalString(item.notes, `${path}.notes`, errors);
    optionalString(item.color, `${path}.color`, errors);
    if (
      item.passivePerception !== undefined &&
      !isString(item.passivePerception) &&
      !isFiniteNumber(item.passivePerception)
    ) {
      pushError(errors, `${path}.passivePerception`, 'ожидалась строка или число');
    }
  });
}

function validateEncounters(value: unknown, errors: string[]): void {
  if (!Array.isArray(value)) {
    pushError(errors, 'encounters', 'ожидался массив');
    return;
  }

  value.forEach((item, index) => {
    const path = `encounters[${index}]`;
    if (!isObject(item)) {
      pushError(errors, path, 'ожидался объект');
      return;
    }

    requireString(item.id, `${path}.id`, errors);
    requireString(item.title, `${path}.title`, errors);
    if (!isStringArray(item.tags)) {
      pushError(errors, `${path}.tags`, 'ожидался массив строк');
    }
    if (!isFiniteNumber(item.createdAt)) {
      pushError(errors, `${path}.createdAt`, 'ожидалось число');
    }
    if (!isFiniteNumber(item.updatedAt)) {
      pushError(errors, `${path}.updatedAt`, 'ожидалось число');
    }
    optionalString(item.description, `${path}.description`, errors);
    optionalString(item.location, `${path}.location`, errors);
    if (item.difficulty !== undefined && !DIFFICULTIES.includes(item.difficulty as string)) {
      pushError(errors, `${path}.difficulty`, 'недопустимая сложность');
    }

    // Soundtrack link (added in the RPG Soundscape Studio 2.0 hybrid):
    // a reference to a player preset. All fields are optional so legacy
    // backups keep importing; a missing preset id simply disables the link.
    optionalString(item.soundPresetId, `${path}.soundPresetId`, errors);
    if (item.soundAutoPlay !== undefined && typeof item.soundAutoPlay !== 'boolean') {
      pushError(errors, `${path}.soundAutoPlay`, 'ожидалось boolean');
    }
    if (item.soundCrossfadeSec !== undefined && !isFiniteNumber(item.soundCrossfadeSec)) {
      pushError(errors, `${path}.soundCrossfadeSec`, 'ожидалось число');
    }

    if (!Array.isArray(item.monsters)) {
      pushError(errors, `${path}.monsters`, 'ожидался массив');
      return;
    }

    item.monsters.forEach((monster, monsterIndex) => {
      const monsterPath = `${path}.monsters[${monsterIndex}]`;
      if (!isObject(monster)) {
        pushError(errors, monsterPath, 'ожидался объект');
        return;
      }

      requireString(monster.id, `${monsterPath}.id`, errors);
      requireString(monster.name, `${monsterPath}.name`, errors);
      if (!CREATURE_TYPES.includes(monster.type as string)) {
        pushError(errors, `${monsterPath}.type`, 'недопустимый тип существа');
      }
      if (!isFiniteNumber(monster.count) || monster.count < 1) {
        pushError(errors, `${monsterPath}.count`, 'ожидалось число не меньше 1');
      }
      if (!isFiniteNumber(monster.maxHp) || monster.maxHp <= 0) {
        pushError(errors, `${monsterPath}.maxHp`, 'ожидалось положительное число');
      }
      if (!isArmorClass(monster.armorClass)) {
        pushError(errors, `${monsterPath}.armorClass`, 'ожидалась строка или число');
      }
      if (!isFiniteNumber(monster.initiativeModifier)) {
        pushError(errors, `${monsterPath}.initiativeModifier`, 'ожидалось число');
      }
      optionalString(monster.templateId, `${monsterPath}.templateId`, errors);
      optionalString(monster.catalogId, `${monsterPath}.catalogId`, errors);
      optionalString(monster.cr, `${monsterPath}.cr`, errors);
      optionalString(monster.notes, `${monsterPath}.notes`, errors);
      optionalString(monster.actionsAndAttacks, `${monsterPath}.actionsAndAttacks`, errors);
      if (monster.statblock !== undefined) {
        validateStatblock(monster.statblock, `${monsterPath}.statblock`, errors);
      }
    });
  });
}

function validateConditions(value: unknown, path: string, errors: string[]): void {
  if (!Array.isArray(value)) {
    pushError(errors, path, 'ожидался массив');
    return;
  }

  value.forEach((condition, index) => {
    const conditionPath = `${path}[${index}]`;
    if (!isObject(condition)) {
      pushError(errors, conditionPath, 'ожидался объект');
      return;
    }
    requireString(condition.id, `${conditionPath}.id`, errors);
    requireString(condition.name, `${conditionPath}.name`, errors);
    if (condition.roundsRemaining !== null && !isFiniteNumber(condition.roundsRemaining)) {
      pushError(errors, `${conditionPath}.roundsRemaining`, 'ожидалось число или null');
    }
    optionalString(condition.color, `${conditionPath}.color`, errors);
    optionalString(condition.icon, `${conditionPath}.icon`, errors);
    optionalString(condition.notes, `${conditionPath}.notes`, errors);
  });
}

function validateLog(value: unknown, errors: string[]): void {
  if (!Array.isArray(value)) {
    pushError(errors, 'activeCombat.log', 'ожидался массив');
    return;
  }

  value.forEach((entry, index) => {
    const path = `activeCombat.log[${index}]`;
    if (!isObject(entry)) {
      pushError(errors, path, 'ожидался объект');
      return;
    }
    requireString(entry.id, `${path}.id`, errors);
    requireString(entry.timestamp, `${path}.timestamp`, errors);
    requireString(entry.message, `${path}.message`, errors);
    if (!isFiniteNumber(entry.round)) {
      pushError(errors, `${path}.round`, 'ожидалось число');
    }
    if (!LOG_TYPES.includes(entry.type as string)) {
      pushError(errors, `${path}.type`, 'недопустимый тип записи');
    }
  });
}

function validateCombatants(value: unknown, errors: string[]): void {
  if (!Array.isArray(value)) {
    pushError(errors, 'activeCombat.combatants', 'ожидался массив');
    return;
  }

  value.forEach((combatant, index) => {
    const path = `activeCombat.combatants[${index}]`;
    if (!isObject(combatant)) {
      pushError(errors, path, 'ожидался объект');
      return;
    }

    requireString(combatant.id, `${path}.id`, errors);
    requireString(combatant.name, `${path}.name`, errors);
    if (!CREATURE_TYPES.includes(combatant.type as string)) {
      pushError(errors, `${path}.type`, 'недопустимый тип существа');
    }
    if (!isFiniteNumber(combatant.initiative)) {
      pushError(errors, `${path}.initiative`, 'ожидалось число');
    }
    if (!isFiniteNumber(combatant.initiativeModifier)) {
      pushError(errors, `${path}.initiativeModifier`, 'ожидалось число');
    }
    if (!isArmorClass(combatant.armorClass)) {
      pushError(errors, `${path}.armorClass`, 'ожидалась строка или число');
    }
    requireString(combatant.notes, `${path}.notes`, errors);
    optionalString(combatant.actionsAndAttacks, `${path}.actionsAndAttacks`, errors);
    if (combatant.statblock !== undefined) {
      validateStatblock(combatant.statblock, `${path}.statblock`, errors);
    }
    optionalString(combatant.catalogId, `${path}.catalogId`, errors);
    optionalString(combatant.cr, `${path}.cr`, errors);
    optionalString(combatant.sourceUrl, `${path}.sourceUrl`, errors);
    if (
      isString(combatant.sourceUrl) &&
      combatant.sourceUrl.trim() !== '' &&
      !/^https?:\/\//i.test(combatant.sourceUrl)
    ) {
      pushError(errors, `${path}.sourceUrl`, 'ожидалась http(s)-ссылка');
    }
    if (typeof combatant.isDefeated !== 'boolean') {
      pushError(errors, `${path}.isDefeated`, 'ожидалось boolean');
    }
    if (typeof combatant.isDelayed !== 'boolean') {
      pushError(errors, `${path}.isDelayed`, 'ожидалось boolean');
    }
    optionalString(combatant.templateId, `${path}.templateId`, errors);
    optionalString(combatant.sourcePartyMemberId, `${path}.sourcePartyMemberId`, errors);
    optionalString(combatant.initiativeGroupId, `${path}.initiativeGroupId`, errors);
    if (
      combatant.groupOrderLocked !== undefined &&
      typeof combatant.groupOrderLocked !== 'boolean'
    ) {
      pushError(errors, `${path}.groupOrderLocked`, 'ожидалось boolean');
    }
    if (
      combatant.notesVisibleByDefault !== undefined &&
      typeof combatant.notesVisibleByDefault !== 'boolean'
    ) {
      pushError(errors, `${path}.notesVisibleByDefault`, 'ожидалось boolean');
    }

    if (!isObject(combatant.hp)) {
      pushError(errors, `${path}.hp`, 'ожидался объект');
    } else {
      if (!isFiniteNumber(combatant.hp.current)) {
        pushError(errors, `${path}.hp.current`, 'ожидалось число');
      }
      if (!isFiniteNumber(combatant.hp.max) || combatant.hp.max <= 0) {
        pushError(errors, `${path}.hp.max`, 'ожидалось положительное число');
      }
      if (!isFiniteNumber(combatant.hp.temp)) {
        pushError(errors, `${path}.hp.temp`, 'ожидалось число');
      }
    }

    validateConditions(combatant.conditions, `${path}.conditions`, errors);
  });
}

function validateTurnHistory(value: unknown, errors: string[]): void {
  if (!Array.isArray(value)) {
    pushError(errors, 'activeCombat.turnHistory', 'ожидался массив');
    return;
  }

  value.forEach((entry, index) => {
    const path = `activeCombat.turnHistory[${index}]`;
    if (!isObject(entry)) {
      pushError(errors, path, 'ожидался объект');
      return;
    }
    optionalString(entry.fromCombatantId, `${path}.fromCombatantId`, errors);
    requireString(entry.toCombatantId, `${path}.toCombatantId`, errors);
    if (!isFiniteNumber(entry.fromRound)) {
      pushError(errors, `${path}.fromRound`, 'ожидалось число');
    }
    if (!isFiniteNumber(entry.toRound)) {
      pushError(errors, `${path}.toRound`, 'ожидалось число');
    }
    validateConditions(entry.conditionsBefore, `${path}.conditionsBefore`, errors);
    optionalString(entry.delayedClearedId, `${path}.delayedClearedId`, errors);
  });
}

function validateActiveCombat(value: unknown, errors: string[]): void {
  if (!isObject(value)) {
    pushError(errors, 'activeCombat', 'ожидался объект');
    return;
  }

  if (typeof value.isActive !== 'boolean') {
    pushError(errors, 'activeCombat.isActive', 'ожидалось boolean');
  }
  if (!isFiniteNumber(value.round) || value.round < 1) {
    pushError(errors, 'activeCombat.round', 'ожидалось число >= 1');
  }
  if (!isFiniteNumber(value.currentTurnIndex) || value.currentTurnIndex < 0) {
    pushError(errors, 'activeCombat.currentTurnIndex', 'ожидалось неотрицательное число');
  } else if (
    !Number.isInteger(value.currentTurnIndex) ||
    (Array.isArray(value.combatants) &&
      (value.combatants.length === 0
        ? value.isActive || value.currentTurnIndex !== 0
        : value.currentTurnIndex >= value.combatants.length))
  ) {
    pushError(errors, 'activeCombat.currentTurnIndex', 'недопустимый индекс текущего хода');
  }
  if (!DICE_SYSTEMS.includes(value.diceSystem as string)) {
    pushError(errors, 'activeCombat.diceSystem', 'недопустимая система броска');
  }
  optionalString(value.encounterTitle, 'activeCombat.encounterTitle', errors);
  optionalString(value.encounterId, 'activeCombat.encounterId', errors);
  validateCombatants(value.combatants, errors);
  validateLog(value.log, errors);
  if (value.turnHistory !== undefined) {
    validateTurnHistory(value.turnHistory, errors);
  }
}

function validateSavedConditions(value: unknown, errors: string[]): void {
  if (!Array.isArray(value)) {
    pushError(errors, 'customConditions', 'ожидался массив');
    return;
  }

  value.forEach((item, index) => {
    const path = `customConditions[${index}]`;
    if (!isObject(item)) {
      pushError(errors, path, 'ожидался объект');
      return;
    }
    requireString(item.id, `${path}.id`, errors);
    requireString(item.name, `${path}.name`, errors);
    requireString(item.color, `${path}.color`, errors);
    optionalString(item.icon, `${path}.icon`, errors);
    optionalString(item.notes, `${path}.notes`, errors);
    if (
      item.defaultDuration !== undefined &&
      item.defaultDuration !== null &&
      !isFiniteNumber(item.defaultDuration)
    ) {
      pushError(errors, `${path}.defaultDuration`, 'ожидалось число или null');
    }
    if (!isFiniteNumber(item.createdAt)) {
      pushError(errors, `${path}.createdAt`, 'ожидалось число');
    }
    if (item.updatedAt !== undefined && !isFiniteNumber(item.updatedAt)) {
      pushError(errors, `${path}.updatedAt`, 'ожидалось число');
    }
  });
}

/**
 * Validates an imported backup before anything is written to localStorage.
 * Returns a list of human-readable errors; an empty list means the data is safe
 * for the current renderers.
 */
export function validateImportData(value: unknown): string[] {
  const errors: string[] = [];
  if (!isObject(value)) {
    return ['Корень файла должен быть объектом'];
  }

  if ('templates' in value) validateTemplates(value.templates, errors);
  if ('party' in value) validateParty(value.party, errors);
  if ('encounters' in value) validateEncounters(value.encounters, errors);
  if ('customConditions' in value) validateSavedConditions(value.customConditions, errors);
  if ('activeCombat' in value && value.activeCombat !== null) {
    validateActiveCombat(value.activeCombat, errors);
  }

  return errors;
}
