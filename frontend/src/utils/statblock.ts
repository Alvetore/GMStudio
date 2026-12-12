import { CombatStatblock, StatblockAbilityEntry } from '../types/combat';
import { CatalogMonster } from '../types/bestiary';

export const ABILITY_META = [
  { key: 'str', label: 'СИЛ' },
  { key: 'dex', label: 'ЛОВ' },
  { key: 'con', label: 'ТЕЛ' },
  { key: 'int', label: 'ИНТ' },
  { key: 'wis', label: 'МУД' },
  { key: 'cha', label: 'ХАР' },
] as const;

export interface ParsedActionSection {
  id: 'actions' | 'bonusActions' | 'reactions' | 'legendaryActions' | 'traits';
  title: string;
  entries: StatblockAbilityEntry[];
}

export interface StatblockRollToken {
  type: 'text' | 'dice' | 'attack' | 'dc' | 'recharge';
  text: string;
  formula?: string;
  modifier?: number;
}

export interface ModifierChip {
  label: string;
  modifier: number;
}

function cloneAbilityEntries(
  entries?: { name: string; description: string }[]
): StatblockAbilityEntry[] | undefined {
  return entries && entries.length > 0
    ? entries.map((entry) => ({ name: entry.name, description: entry.description }))
    : undefined;
}

export function cloneStatblock(statblock?: CombatStatblock): CombatStatblock | undefined {
  if (!statblock) return undefined;
  return {
    ...statblock,
    stats: statblock.stats ? { ...statblock.stats } : undefined,
    traits: cloneAbilityEntries(statblock.traits),
    actions: cloneAbilityEntries(statblock.actions),
    bonusActions: cloneAbilityEntries(statblock.bonusActions),
    reactions: cloneAbilityEntries(statblock.reactions),
    legendaryActions: cloneAbilityEntries(statblock.legendaryActions),
  };
}

export function extractStatblockFromCatalogMonster(monster: CatalogMonster): CombatStatblock {
  return {
    size: monster.size || undefined,
    category: monster.category || undefined,
    alignment: monster.alignment || undefined,
    hpFormula: monster.hpFormula || undefined,
    acNote: monster.acNote || undefined,
    speed: monster.speed || undefined,
    stats: monster.stats ? { ...monster.stats } : undefined,
    savingThrows: monster.savingThrows || undefined,
    skills: monster.skills || undefined,
    damageVulnerabilities: monster.damageVulnerabilities || undefined,
    damageResistances: monster.damageResistances || undefined,
    damageImmunities: monster.damageImmunities || undefined,
    conditionImmunities: monster.conditionImmunities || undefined,
    senses: monster.senses || undefined,
    languages: monster.languages || undefined,
    traits: cloneAbilityEntries(monster.traits),
    actions: cloneAbilityEntries(monster.actions),
    bonusActions: cloneAbilityEntries(monster.bonusActions),
    reactions: cloneAbilityEntries(monster.reactions),
    legendaryActions: cloneAbilityEntries(monster.legendaryActions),
  };
}

const SECTION_HEADINGS: Array<{
  pattern: RegExp;
  id: ParsedActionSection['id'];
  title: string;
}> = [
  { pattern: /^(?:действия|actions)\s*:?\s*$/i, id: 'actions', title: 'Действия' },
  {
    pattern: /^(?:бонусные\s+действия|bonus\s+actions)\s*:?\s*$/i,
    id: 'bonusActions',
    title: 'Бонусные действия',
  },
  { pattern: /^(?:реакции|reactions)\s*:?\s*$/i, id: 'reactions', title: 'Реакции' },
  {
    pattern: /^(?:легендарные\s+действия|legendary\s+actions)\s*:?\s*$/i,
    id: 'legendaryActions',
    title: 'Легендарные действия',
  },
  {
    pattern: /^(?:особенности|черты|traits)\s*:?\s*$/i,
    id: 'traits',
    title: 'Особенности',
  },
];

function parseAbilityLine(line: string): StatblockAbilityEntry {
  const dotMatch = line.match(/^([^.:]{1,70})\.\s+(.+)$/);
  if (dotMatch) {
    return { name: dotMatch[1].trim(), description: dotMatch[2].trim() };
  }
  const colonMatch = line.match(/^([^:]{1,70}):\s+(.+)$/);
  if (colonMatch) {
    return { name: colonMatch[1].trim(), description: colonMatch[2].trim() };
  }
  return { name: '', description: line };
}

export function parseTextActionsToSections(text?: string): ParsedActionSection[] {
  if (!text || !text.trim()) return [];

  const buckets = new Map<ParsedActionSection['id'], ParsedActionSection>();
  let currentId: ParsedActionSection['id'] = 'actions';
  let currentTitle = 'Действия и способности';

  const ensureBucket = (id: ParsedActionSection['id'], title: string) => {
    let bucket = buckets.get(id);
    if (!bucket) {
      bucket = { id, title, entries: [] };
      buckets.set(id, bucket);
    }
    return bucket;
  };

  for (const rawLine of text.split('\n')) {
    const line = rawLine.trim();
    if (!line) continue;

    const heading = SECTION_HEADINGS.find((candidate) => candidate.pattern.test(line));
    if (heading) {
      currentId = heading.id;
      currentTitle = heading.title;
      continue;
    }

    ensureBucket(currentId, currentTitle).entries.push(parseAbilityLine(line));
  }

  const order: ParsedActionSection['id'][] = [
    'actions',
    'bonusActions',
    'reactions',
    'legendaryActions',
    'traits',
  ];

  return order
    .map((id) => buckets.get(id))
    .filter((section): section is ParsedActionSection => Boolean(section && section.entries.length > 0));
}

export function getStatblockSections(
  statblock?: CombatStatblock,
  fallbackText?: string
): ParsedActionSection[] {
  if (statblock) {
    const sections: ParsedActionSection[] = [];
    const pushIfAny = (
      id: ParsedActionSection['id'],
      title: string,
      entries?: StatblockAbilityEntry[]
    ) => {
      if (entries && entries.length > 0) {
        sections.push({ id, title, entries });
      }
    };
    pushIfAny('actions', 'Действия', statblock.actions);
    pushIfAny('bonusActions', 'Бонусные действия', statblock.bonusActions);
    pushIfAny('reactions', 'Реакции', statblock.reactions);
    pushIfAny('legendaryActions', 'Легендарные действия', statblock.legendaryActions);
    pushIfAny('traits', 'Особенности', statblock.traits);
    if (sections.length > 0) return sections;
  }

  return parseTextActionsToSections(fallbackText);
}

const TOKEN_PATTERN =
  /(?<![\p{L}\p{N}])(\d+\s*[dдк]\s*\d+(?:\s*[+-]\s*\d+)?)(?![\p{L}\p{N}])|(атак[аеи]\s*:\s*)([+-]\d+)|([+-]\d+)(?=\s*к\s*(?:попаданию|атаке))|(?<![\p{L}\p{N}])((?:Сл|DC)\s+(?:[а-яёa-z]+\s+){0,2}\d+)(?![\p{L}\p{N}])|(\((?:перезарядка[^)]+|recharge[^)]+|\d+\/(?:день|отдых|ход)[^)]*)\))/giu;

export function tokenizeAbilityDescription(text: string): StatblockRollToken[] {
  if (!text) return [];
  const tokens: StatblockRollToken[] = [];
  let cursor = 0;

  TOKEN_PATTERN.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = TOKEN_PATTERN.exec(text)) !== null) {
    const matchStart = match.index;
    const fullMatch = match[0];

    if (match[1]) {
      if (matchStart > cursor) tokens.push({ type: 'text', text: text.slice(cursor, matchStart) });
      tokens.push({
        type: 'dice',
        text: fullMatch,
        formula: fullMatch.replace(/\s+/g, ''),
      });
      cursor = matchStart + fullMatch.length;
    } else if (match[2] && match[3]) {
      const prefix = match[2];
      const modText = match[3];
      const modStart = matchStart + prefix.length;
      if (modStart > cursor) tokens.push({ type: 'text', text: text.slice(cursor, modStart) });
      tokens.push({
        type: 'attack',
        text: modText,
        modifier: parseInt(modText, 10),
      });
      cursor = matchStart + fullMatch.length;
    } else if (match[4]) {
      if (matchStart > cursor) tokens.push({ type: 'text', text: text.slice(cursor, matchStart) });
      tokens.push({
        type: 'attack',
        text: match[4],
        modifier: parseInt(match[4], 10),
      });
      cursor = matchStart + fullMatch.length;
    } else if (match[5]) {
      if (matchStart > cursor) tokens.push({ type: 'text', text: text.slice(cursor, matchStart) });
      tokens.push({ type: 'dc', text: match[5] });
      cursor = matchStart + fullMatch.length;
    } else if (match[6]) {
      if (matchStart > cursor) tokens.push({ type: 'text', text: text.slice(cursor, matchStart) });
      tokens.push({ type: 'recharge', text: match[6] });
      cursor = matchStart + fullMatch.length;
    }
  }

  if (cursor < text.length) {
    tokens.push({ type: 'text', text: text.slice(cursor) });
  }

  return tokens;
}

export function parseModifierChips(text?: string): ModifierChip[] {
  if (!text) return [];
  return text
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean)
    .flatMap((part) => {
      const match = part.match(/^(.+?)\s+([+-]\d+)$/);
      if (!match) return [];
      const modifier = parseInt(match[2], 10);
      if (!Number.isFinite(modifier)) return [];
      return [{ label: match[1].trim(), modifier }];
    });
}
