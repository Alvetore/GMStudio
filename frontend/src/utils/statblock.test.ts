import { describe, expect, it } from 'vitest';
import { CatalogMonster } from '../types/bestiary';
import {
  extractStatblockFromCatalogMonster,
  getStatblockSections,
  parseModifierChips,
  tokenizeAbilityDescription,
} from './statblock';

const sampleMonster: CatalogMonster = {
  id: '5e24-aarakocra-aeromancer',
  name: 'Ааракокра аэромант',
  englishName: 'Aarakocra Aeromancer',
  edition: '5e24',
  cr: '4',
  crNum: 4,
  size: 'Средний',
  category: 'Элементаль',
  alignment: 'Нейтральный',
  maxHp: 66,
  hpFormula: '12d8+12',
  armorClass: 16,
  speed: '20 футов, Полёта 50 футов',
  initiativeModifier: 3,
  stats: { str: 10, dex: 16, con: 12, int: 13, wis: 17, cha: 12 },
  savingThrows: 'ЛОВ +5, МДР +5',
  skills: 'Восприятие +7, Природа +5',
  damageResistances: 'электричество',
  senses: 'пассивное Восприятие 17',
  traits: [{ name: 'Полёт', description: 'Скорость полёта 50 футов.' }],
  actions: [
    {
      name: 'Посох ветра',
      description:
        'Бросок рукопашной или дальнобойной атаки: +5, досягаемость 5 фт. Попадание: 7 (1к8 + 3) Дробящего урона плюс 11 (2к10) урона Электричеством.',
    },
  ],
  reactions: [{ name: 'Плавное падение (1/день)', description: 'Реакцией замедляет падение.' }],
  notes: '',
  sourceUrl: 'https://next.dnd.su/bestiary/21152-aarakocra-aeromancer/',
  sourceLabel: 'next.dnd.su (5e24)',
};

describe('statblock helpers', () => {
  it('extracts structured defenses, saves, skills, and sections from catalog monsters', () => {
    const statblock = extractStatblockFromCatalogMonster(sampleMonster);

    expect(statblock.speed).toBe('20 футов, Полёта 50 футов');
    expect(statblock.savingThrows).toBe('ЛОВ +5, МДР +5');
    expect(statblock.damageResistances).toBe('электричество');
    expect(statblock.stats?.wis).toBe(17);

    const sections = getStatblockSections(statblock);
    expect(sections.map((section) => section.id)).toEqual(['actions', 'reactions', 'traits']);
  });

  it('falls back to parsing plain text actions into combat sections', () => {
    const sections = getStatblockSections(
      undefined,
      'Черты:\nТактика стаи. Преимущество на атаки.\n\nДействия:\nУкус. +4 к попаданию, 1d6+2 колющего урона.'
    );

    expect(sections.map((s) => s.id)).toEqual(['actions', 'traits']);
    expect(sections[0].entries[0]).toEqual({
      name: 'Укус',
      description: '+4 к попаданию, 1d6+2 колющего урона.',
    });
  });

  it('tokenizes dice formulas, attack modifiers, DCs, and recharge tags without altering text', () => {
    const description =
      'Бросок рукопашной или дальнобойной атаки: +5, досягаемость 5 фт. Попадание: 7 (1к8 + 3) урона и Сл 14 Тел (перезарядка 5–6).';
    const tokens = tokenizeAbilityDescription(description);

    expect(tokens.map((token) => token.text).join('')).toBe(description);
    expect(tokens.filter((token) => token.type === 'attack').map((t) => t.modifier)).toEqual([5]);
    expect(tokens.filter((token) => token.type === 'dice').map((t) => t.formula)).toEqual(['1к8+3']);
    expect(tokens.filter((token) => token.type === 'dc').map((t) => t.text)).toEqual(['Сл 14']);
    expect(tokens.filter((token) => token.type === 'recharge').map((t) => t.text)).toEqual([
      '(перезарядка 5–6)',
    ]);
  });

  it('parses saving throw and skill strings into clickable modifier chips', () => {
    expect(parseModifierChips('ЛОВ +5, МДР +5')).toEqual([
      { label: 'ЛОВ', modifier: 5 },
      { label: 'МДР', modifier: 5 },
    ]);
    expect(parseModifierChips('Скрытность +6, Обман -1')).toEqual([
      { label: 'Скрытность', modifier: 6 },
      { label: 'Обман', modifier: -1 },
    ]);
  });
});
