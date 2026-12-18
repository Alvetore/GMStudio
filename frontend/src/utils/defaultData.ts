import { CreatureTemplate, PartyMember, Encounter } from '../types/combat';

export const DEFAULT_TEMPLATES: CreatureTemplate[] = [
  {
    id: 'tpl-goblin-archer',
    name: 'Гоблин-лучник',
    englishName: 'Goblin',
    edition: '5e14',
    cr: '1/4',
    type: 'enemy',
    maxHp: 7,
    armorClass: 15,
    initiativeModifier: 2,
    tags: ['5e14', 'Гуманоид', 'CR 1/4', 'Маленький', 'Гоблиноид', 'Стрелок'],
    notes: 'Держится на дистанции и использует укрытие.',
    actionsAndAttacks:
      'Действия:\nКороткий лук. Дальнобойная атака оружием: +4 к попаданию, дистанция 80/320 футов, одна цель. Попадание: 5 (1к6 + 2) колющего урона.\nСкимитар. Рукопашная атака оружием: +4 к попаданию, досягаемость 5 футов, одна цель. Попадание: 5 (1к6 + 2) рубящего урона.\n\nБонусные действия:\nПроворный побег. Гоблин может в каждом своём ходу бонусным действием совершать действие Засада или Отход.',
    statblock: {
      size: 'Маленький',
      category: 'Гуманоид',
      alignment: 'Нейтрально-злой',
      hpFormula: '2d6',
      acNote: 'кожаный доспех, щит',
      speed: '30 футов',
      stats: { str: 8, dex: 14, con: 10, int: 10, wis: 8, cha: 8 },
      skills: 'Скрытность +6',
      senses: 'тёмное зрение 60 футов, пассивное Восприятие 9',
      languages: 'Общий, Гоблинский',
      actions: [
        {
          name: 'Короткий лук',
          description:
            'Дальнобойная атака оружием: +4 к попаданию, дистанция 80/320 футов, одна цель. Попадание: 5 (1к6 + 2) колющего урона.',
        },
        {
          name: 'Скимитар',
          description:
            'Рукопашная атака оружием: +4 к попаданию, досягаемость 5 футов, одна цель. Попадание: 5 (1к6 + 2) рубящего урона.',
        },
      ],
      bonusActions: [
        {
          name: 'Проворный побег',
          description:
            'Гоблин может в каждом своём ходу бонусным действием совершать действие Засада или Отход.',
        },
      ],
    },
    createdAt: Date.now() - 100000,
  },
  {
    id: 'tpl-skeleton',
    name: 'Скелет-воин',
    englishName: 'Skeleton',
    edition: '5e14',
    cr: '1/4',
    type: 'enemy',
    maxHp: 13,
    armorClass: 13,
    initiativeModifier: 2,
    tags: ['5e14', 'Нежить', 'CR 1/4', 'Средний', 'Пехота'],
    notes: 'Нежить. Уязвим к дробящему урону, иммунитет к яду.',
    actionsAndAttacks:
      'Действия:\nКороткий меч. Рукопашная атака оружием: +4 к попаданию, досягаемость 5 футов, одна цель. Попадание: 5 (1к6 + 2) колющего урона.\nКороткий лук. Дальнобойная атака оружием: +4 к попаданию, дистанция 80/320 футов, одна цель. Попадание: 5 (1к6 + 2) колющего урона.',
    statblock: {
      size: 'Средний',
      category: 'Нежить',
      alignment: 'Законно-злой',
      hpFormula: '2d8+4',
      acNote: 'обломки доспехов',
      speed: '30 футов',
      stats: { str: 10, dex: 14, con: 15, int: 6, wis: 8, cha: 5 },
      damageVulnerabilities: 'дробящий',
      damageImmunities: 'яд',
      conditionImmunities: 'истощение, отравление',
      senses: 'тёмное зрение 60 футов, пассивное Восприятие 9',
      languages: 'понимает все языки, известные при жизни, но не говорит',
      actions: [
        {
          name: 'Короткий меч',
          description:
            'Рукопашная атака оружием: +4 к попаданию, досягаемость 5 футов, одна цель. Попадание: 5 (1к6 + 2) колющего урона.',
        },
        {
          name: 'Короткий лук',
          description:
            'Дальнобойная атака оружием: +4 к попаданию, дистанция 80/320 футов, одна цель. Попадание: 5 (1к6 + 2) колющего урона.',
        },
      ],
    },
    createdAt: Date.now() - 90000,
  },
  {
    id: 'tpl-ogre',
    name: 'Огр-крушитель',
    englishName: 'Ogre',
    edition: '5e14',
    cr: '2',
    type: 'enemy',
    maxHp: 59,
    armorClass: 11,
    initiativeModifier: -1,
    tags: ['5e14', 'Великан', 'CR 2', 'Большой', 'Босс/Танк'],
    notes: 'Атакует ближайшую цель, ломает укрытия.',
    actionsAndAttacks:
      'Действия:\nПалица. Рукопашная атака оружием: +6 к попаданию, досягаемость 5 футов, одна цель. Попадание: 13 (2к8 + 4) дробящего урона.\nМетательное копьё. Рукопашная или дальнобойная атака оружием: +6 к попаданию, досягаемость 5 футов или дистанция 30/120 футов, одна цель. Попадание: 11 (2к6 + 4) колющего урона.',
    statblock: {
      size: 'Большой',
      category: 'Великан',
      alignment: 'Хаотично-злой',
      hpFormula: '7d10+21',
      acNote: 'шкурный доспех',
      speed: '40 футов',
      stats: { str: 19, dex: 8, con: 16, int: 5, wis: 7, cha: 7 },
      senses: 'тёмное зрение 60 футов, пассивное Восприятие 8',
      languages: 'Общий, Великаний',
      actions: [
        {
          name: 'Палица',
          description:
            'Рукопашная атака оружием: +6 к попаданию, досягаемость 5 футов, одна цель. Попадание: 13 (2к8 + 4) дробящего урона.',
        },
        {
          name: 'Метательное копьё',
          description:
            'Рукопашная или дальнобойная атака оружием: +6 к попаданию, досягаемость 5 футов или дистанция 30/120 футов, одна цель. Попадание: 11 (2к6 + 4) колющего урона.',
        },
      ],
    },
    createdAt: Date.now() - 80000,
  },
  {
    id: 'tpl-guard-ally',
    name: 'Городской стражник',
    englishName: 'Guard',
    edition: '5e14',
    cr: '1/8',
    type: 'ally',
    maxHp: 11,
    armorClass: 16,
    initiativeModifier: 1,
    tags: ['5e14', 'Гуманоид', 'CR 1/8', 'Средний', 'Союзник'],
    notes: 'Держит строй и защищает союзников.',
    actionsAndAttacks:
      'Действия:\nКопьё. Рукопашная или дальнобойная атака оружием: +3 к попаданию, досягаемость 5 футов или дистанция 20/60 футов, одна цель. Попадание: 4 (1к6 + 1) колющего урона, или 5 (1к8 + 1) колющего урона, если используется двумя руками для совершения рукопашной атаки.',
    statblock: {
      size: 'Средний',
      category: 'Гуманоид',
      alignment: 'Законно-добрый',
      hpFormula: '2d8+2',
      acNote: 'кольчужная рубаха, щит',
      speed: '30 футов',
      stats: { str: 13, dex: 12, con: 12, int: 10, wis: 11, cha: 10 },
      skills: 'Восприятие +2',
      senses: 'пассивное Восприятие 12',
      languages: 'Общий',
      actions: [
        {
          name: 'Копьё',
          description:
            'Рукопашная или дальнобойная атака оружием: +3 к попаданию, досягаемость 5 футов или дистанция 20/60 футов, одна цель. Попадание: 4 (1к6 + 1) колющего урона, или 5 (1к8 + 1) колющего урона, если используется двумя руками для совершения рукопашной атаки.',
        },
      ],
    },
    createdAt: Date.now() - 70000,
  },
];

export const DEFAULT_PARTY: PartyMember[] = [
  {
    id: 'hero-1',
    name: 'Торин Железнобок',
    playerName: 'Алексей',
    maxHp: 28,
    currentHp: 28,
    armorClass: 18,
    initiativeModifier: 0,
    passivePerception: 13,
    notes: 'Воин / Дварф. Всплеск действий, Защитная стойка.',
    color: '#3b82f6',
  },
  {
    id: 'hero-2',
    name: 'Элиас Ночной Ветер',
    playerName: 'Дмитрий',
    maxHp: 21,
    currentHp: 21,
    armorClass: 15,
    initiativeModifier: 4,
    passivePerception: 16,
    notes: 'Плут / Эльф. Скрытая атака (+2d6), Хитрое действие.',
    color: '#10b981',
  },
  {
    id: 'hero-3',
    name: 'Мира Лучезарная',
    playerName: 'Елена',
    maxHp: 24,
    currentHp: 24,
    armorClass: 16,
    initiativeModifier: 1,
    passivePerception: 15,
    notes: 'Жрец Домена Жизни. Лечащее слово, Благословение.',
    color: '#eab308',
  },
  {
    id: 'hero-4',
    name: 'Ваэлин Пеплорожденный',
    playerName: 'Михаил',
    maxHp: 18,
    currentHp: 18,
    armorClass: 12,
    initiativeModifier: 2,
    passivePerception: 12,
    notes: 'Волшебник. Огненный шар, Щит (+5 КД реакцией), Туманный шаг.',
    color: '#a855f7',
  },
];

const [defaultGoblinArcher, , defaultOgre] = DEFAULT_TEMPLATES;

export const DEFAULT_ENCOUNTERS: Encounter[] = [
  {
    id: 'enc-sample-ambush',
    title: 'Засада на заброшенном тракте',
    description: 'Группа гоблинов устраивает засаду в густых кустах на холме над узкой дорогой.',
    location: 'Лесной тракт, скалистый овраг',
    tags: ['Дорога', 'Засада', 'Гоблины'],
    difficulty: 'medium',
    createdAt: Date.now() - 50000,
    updatedAt: Date.now() - 50000,
    monsters: [
      {
        id: 'enc-m-1',
        templateId: defaultGoblinArcher.id,
        cr: defaultGoblinArcher.cr,
        name: defaultGoblinArcher.name,
        type: defaultGoblinArcher.type,
        count: 3,
        maxHp: defaultGoblinArcher.maxHp,
        armorClass: defaultGoblinArcher.armorClass,
        initiativeModifier: defaultGoblinArcher.initiativeModifier,
        notes: 'Сидят на уступах в укрытии (+2 к КД).',
        actionsAndAttacks: defaultGoblinArcher.actionsAndAttacks,
        statblock: defaultGoblinArcher.statblock,
      },
      {
        id: 'enc-m-2',
        templateId: defaultOgre.id,
        cr: defaultOgre.cr,
        name: defaultOgre.name,
        type: defaultOgre.type,
        count: 1,
        maxHp: defaultOgre.maxHp,
        armorClass: defaultOgre.armorClass,
        initiativeModifier: defaultOgre.initiativeModifier,
        notes: 'Выходит из леса на 2-й раунд, ломая деревья.',
        actionsAndAttacks: defaultOgre.actionsAndAttacks,
        statblock: defaultOgre.statblock,
      },
    ],
  },
];

export const STANDARD_CONDITIONS = [
  { name: 'Ослеплен (Blinded)', color: '#64748b', icon: '🙈' },
  { name: 'Очарован (Charmed)', color: '#ec4899', icon: '💗' },
  { name: 'Глухой (Deafened)', color: '#94a3b8', icon: '🔇' },
  { name: 'Испуган (Frightened)', color: '#f59e0b', icon: '😱' },
  { name: 'Схвачен (Grappled)', color: '#d97706', icon: '✊' },
  { name: 'Недееспособен (Incapacitated)', color: '#ef4444', icon: '💫' },
  { name: 'Невидимый (Invisible)', color: '#06b6d4', icon: '👻' },
  { name: 'Парализован (Paralyzed)', color: '#b91c1c', icon: '⚡' },
  { name: 'Окаменевший (Petrified)', color: '#78716c', icon: '🗿' },
  { name: 'Отравлен (Poisoned)', color: '#22c55e', icon: '☠️' },
  { name: 'Сбит с ног (Prone)', color: '#a1a1aa', icon: '⬇️' },
  { name: 'Опутан (Restrained)', color: '#eab308', icon: '⛓️' },
  { name: 'Оглушен (Stunned)', color: '#dc2626', icon: '💥' },
  { name: 'Без сознания (Unconscious)', color: '#7f1d1d', icon: '😵' },
  { name: 'Концентрация (Concentrating)', color: '#8b5cf6', icon: '🧠' },
  { name: 'Благословение (Blessed)', color: '#3b82f6', icon: '✨' },
];
