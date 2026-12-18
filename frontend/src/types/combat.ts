export type CreatureType = 'enemy' | 'player' | 'ally' | 'neutral' | 'hazard';

export interface Condition {
  id: string;
  name: string;
  roundsRemaining: number | null; // null = бессрочно до снятия
  color?: string; // hex или tailwind класс
  icon?: string; // emoji или короткий символ
  notes?: string;
}

export interface SavedCondition {
  id: string;
  name: string;
  color: string;
  icon?: string;
  defaultDuration?: number | null;
  notes?: string;
  createdAt: number;
  updatedAt?: number;
}

export interface TurnHistoryEntry {
  fromCombatantId?: string;
  toCombatantId: string;
  fromRound: number;
  toRound: number;
  conditionsBefore: Condition[];
  delayedClearedId?: string;
}

export interface StatblockAbilityEntry {
  name: string;
  description: string;
}

export interface CombatStatblock {
  size?: string;
  category?: string;
  alignment?: string;
  hpFormula?: string;
  acNote?: string;
  speed?: string;
  stats?: {
    str: number;
    dex: number;
    con: number;
    int: number;
    wis: number;
    cha: number;
  };
  savingThrows?: string;
  skills?: string;
  damageVulnerabilities?: string;
  damageResistances?: string;
  damageImmunities?: string;
  conditionImmunities?: string;
  senses?: string;
  languages?: string;
  traits?: StatblockAbilityEntry[];
  actions?: StatblockAbilityEntry[];
  bonusActions?: StatblockAbilityEntry[];
  reactions?: StatblockAbilityEntry[];
  legendaryActions?: StatblockAbilityEntry[];
}

export interface CreatureTemplate {
  id: string;
  catalogId?: string;
  name: string;
  englishName?: string;
  type: CreatureType;
  maxHp: number;
  armorClass: string | number; // КД / Защита
  initiativeModifier: number; // +2, 0, -1
  tags: string[]; // ['Гоблиноид', 'Лучник']
  notes: string; // Заметки мастера
  actionsAndAttacks?: string; // Действия, атаки и способности
  statblock?: CombatStatblock;
  cr?: string;
  edition?: '5e14' | '5e24' | 'custom';
  sourceUrl?: string;
  sourceLabel?: string;
  notesVisibleByDefault?: boolean;
  createdAt: number;
}

export interface PartyMember {
  id: string;
  name: string;
  playerName?: string;
  maxHp: number;
  currentHp: number;
  armorClass: string | number;
  initiativeModifier: number;
  passivePerception?: number | string;
  notes?: string;
  color?: string;
}

export interface EncounterMonster {
  id: string; // уникальный ID записи в энкаунтере
  templateId?: string; // ID связанного шаблона, если есть
  catalogId?: string;
  cr?: string;
  name: string;
  type: CreatureType;
  count: number; // количество (например 3 гоблина)
  maxHp: number;
  armorClass: string | number;
  initiativeModifier: number;
  notes?: string;
  actionsAndAttacks?: string;
  statblock?: CombatStatblock;
}

export interface Encounter {
  id: string;
  title: string;
  description?: string;
  location?: string;
  tags: string[];
  monsters: EncounterMonster[];
  difficulty?: 'easy' | 'medium' | 'hard' | 'deadly' | 'custom';
  createdAt: number;
  updatedAt: number;
  // Звуковое сопровождение: ссылка на пресет-сцену музыкального плеера.
  // Пресет хранится на сервере (presets.json) и живёт отдельно от энкаунтера,
  // поэтому при потере пресета (другой ПК, чужой бэкап) привязка просто
  // перестаёт срабатывать — без падений.
  soundPresetId?: string;
  soundAutoPlay?: boolean; // запускать пресет при старте боя (default: true)
  soundCrossfadeSec?: number; // кроссфейд в секундах, 0..5 (default: 1.5)
}

export interface Combatant {
  id: string;
  name: string;
  type: CreatureType;
  initiative: number;
  initiativeModifier: number;
  hp: {
    current: number;
    max: number;
    temp: number;
  };
  armorClass: string | number;
  conditions: Condition[];
  notes: string;
  actionsAndAttacks?: string;
  statblock?: CombatStatblock;
  catalogId?: string;
  cr?: string;
  sourceUrl?: string;
  notesVisibleByDefault?: boolean;
  isDefeated: boolean; // повержен / без сознания
  isDelayed: boolean; // задержал ход
  templateId?: string;
  sourcePartyMemberId?: string;
  initiativeGroupId?: string; // общая группа инициативы (монстры или герой + призывы)
  groupOrderLocked?: boolean; // мастер вручную поменял порядок внутри группы
}

export interface CombatLogEntry {
  id: string;
  timestamp: string;
  round: number;
  message: string;
  type: 'damage' | 'heal' | 'turn' | 'round' | 'condition' | 'system' | 'roll';
}

export type DiceSystem = 'd20' | 'd10' | '2d6' | '3d6' | 'manual';

export interface ActiveCombatState {
  isActive: boolean;
  round: number;
  currentTurnIndex: number;
  combatants: Combatant[];
  log: CombatLogEntry[];
  diceSystem: DiceSystem;
  encounterTitle?: string;
  encounterId?: string;
  turnHistory?: TurnHistoryEntry[];
}

export interface AppDataExport {
  version: number;
  exportDate: string;
  templates: CreatureTemplate[];
  party: PartyMember[];
  encounters: Encounter[];
  activeCombat?: ActiveCombatState | null;
  customConditions?: SavedCondition[];
}
