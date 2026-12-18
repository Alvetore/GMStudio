import React, { useState, useEffect } from 'react';
import {
  Encounter,
  EncounterMonster,
  CreatureTemplate,
  CreatureType,
} from '../../types/combat';
import { Preset } from '../../types';
import { useDialogAccessibility } from '../../utils/useDialogAccessibility';
import { NumericInput } from '../common/NumericInput';
import {
  X,
  Plus,
  Trash2,
  Sword,
  MapPin,
  Tag,
  Skull,
  FileText,
  Minus,
  Music,
  Camera,
} from 'lucide-react';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  onSave: (encounter: Encounter) => void;
  templates: CreatureTemplate[];
  initialEncounter?: Encounter | null;
  // Soundtrack link: list of sound presets (from the player's server-side
  // storage) + a callback that snapshots the current mixer into a new
  // preset and returns it for immediate linking.
  soundPresets: Preset[];
  onCreatePresetFromMixer: (name: string) => Promise<Preset | null>;
}

const CROSSFADE_OPTIONS: { value: number; label: string }[] = [
  { value: 0, label: 'Без кроссфейда' },
  { value: 1, label: '1 сек' },
  { value: 1.5, label: '1.5 сек' },
  { value: 3, label: '3 сек' },
  { value: 5, label: '5 сек' },
];

export const EncounterFormModal: React.FC<Props> = ({
  isOpen,
  onClose,
  onSave,
  templates,
  initialEncounter,
  soundPresets,
  onCreatePresetFromMixer,
}) => {
  const [title, setTitle] = useState('');
  const [location, setLocation] = useState('');
  const [description, setDescription] = useState('');
  const [difficulty, setDifficulty] = useState<Encounter['difficulty']>('medium');
  const [tags, setTags] = useState<string[]>([]);
  const [customTag, setCustomTag] = useState('');
  const [monsters, setMonsters] = useState<EncounterMonster[]>([]);
  const [selectedTemplateId, setSelectedTemplateId] = useState<string>('');
  const [expandedMonsterId, setExpandedMonsterId] = useState<string | null>(null);
  const [error, setError] = useState('');

  // Soundtrack link state
  const [soundPresetId, setSoundPresetId] = useState<string>('');
  const [soundAutoPlay, setSoundAutoPlay] = useState(true);
  const [soundCrossfadeSec, setSoundCrossfadeSec] = useState(1.5);
  const [isSnapshotting, setIsSnapshotting] = useState(false);

  useEffect(() => {
    if (initialEncounter) {
      setTitle(initialEncounter.title);
      setLocation(initialEncounter.location || '');
      setDescription(initialEncounter.description || '');
      setDifficulty(initialEncounter.difficulty || 'medium');
      setTags([...initialEncounter.tags]);
      setMonsters(initialEncounter.monsters.map((monster) => ({ ...monster })));
      setSoundPresetId(initialEncounter.soundPresetId || '');
      setSoundAutoPlay(initialEncounter.soundAutoPlay !== false);
      setSoundCrossfadeSec(initialEncounter.soundCrossfadeSec ?? 1.5);
    } else {
      setTitle('');
      setLocation('');
      setDescription('');
      setDifficulty('medium');
      setTags([]);
      setMonsters([]);
      setSoundPresetId('');
      setSoundAutoPlay(true);
      setSoundCrossfadeSec(1.5);
    }
    setExpandedMonsterId(null);
    setError('');
  }, [initialEncounter?.id, isOpen]);

  useEffect(() => {
    setSelectedTemplateId((current) =>
      isOpen && templates.some((template) => template.id === current)
        ? current
        : templates[0]?.id ?? ''
    );
  }, [templates, isOpen]);

  const dialogRef = useDialogAccessibility(isOpen, onClose);

  if (!isOpen) return null;

  // Add monster from template
  const handleAddFromTemplate = () => {
    const targetId = selectedTemplateId || (templates.length > 0 ? templates[0].id : '');
    const tpl = templates.find((t) => t.id === targetId) || templates[0];
    if (!tpl) return;

    // Merge only a plain, untouched group. Custom per-instance notes/actions
    // and split (numbered) entries must stay independent.
    const existingIndex = monsters.findIndex(
      (m) =>
        m.templateId === tpl.id &&
        m.name === tpl.name &&
        (m.notes || '') === (tpl.notes || '') &&
        (m.actionsAndAttacks || '') === (tpl.actionsAndAttacks || '')
    );
    if (existingIndex !== -1) {
      const existingId = monsters[existingIndex].id;
      setMonsters(
        monsters.map((monster) =>
          monster.id === existingId ? { ...monster, count: monster.count + 1 } : monster
        )
      );
      return;
    }

    const newMonster: EncounterMonster = {
      id: `enc-m-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      templateId: tpl.id,
      catalogId: tpl.catalogId,
      cr: tpl.cr,
      name: tpl.name,
      type: tpl.type,
      count: 1,
      maxHp: tpl.maxHp,
      armorClass: tpl.armorClass,
      initiativeModifier: tpl.initiativeModifier,
      notes: tpl.notes,
      actionsAndAttacks: tpl.actionsAndAttacks,
      statblock: tpl.statblock,
    };

    setMonsters([...monsters, newMonster]);
  };

  // Add ad-hoc custom monster directly to encounter
  const handleAddCustomMonster = () => {
    const newMonster: EncounterMonster = {
      id: `enc-m-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: 'Новый противник',
      type: 'enemy',
      count: 1,
      maxHp: 15,
      armorClass: '13',
      initiativeModifier: 1,
      notes: '',
      actionsAndAttacks: '',
    };
    setMonsters([...monsters, newMonster]);
  };

  const handleUpdateMonster = (id: string, updates: Partial<EncounterMonster>) => {
    setMonsters(
      monsters.map((m) => (m.id === id ? { ...m, ...updates } : m))
    );
  };

  const handleRemoveMonster = (id: string) => {
    setMonsters(monsters.filter((m) => m.id !== id));
    setExpandedMonsterId((current) => (current === id ? null : current));
  };

  const handleSplitMonster = (id: string) => {
    const target = monsters.find((monster) => monster.id === id);
    if (!target || target.count <= 1) return;

    const baseName = target.name.replace(/\s+\d+$/, '').trim() || target.name;
    const stamp = Date.now();
    const copies: EncounterMonster[] = Array.from({ length: target.count }, (_, index) => ({
      ...target,
      id: `enc-m-${stamp}-${Math.random().toString(36).slice(2, 6)}-${index}`,
      name: `${baseName} ${index + 1}`,
      count: 1,
      notes: target.notes || '',
      actionsAndAttacks: target.actionsAndAttacks || '',
    }));

    setMonsters(monsters.flatMap((monster) => (monster.id === id ? copies : [monster])));
    setExpandedMonsterId(copies[0]?.id ?? null);
  };

  const handleAddCustomTag = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = customTag.trim();
    if (clean && !tags.includes(clean)) {
      setTags([...tags, clean]);
      setCustomTag('');
    }
  };

  const handleRemoveTag = (tagToRemove: string) => {
    setTags(tags.filter((t) => t !== tagToRemove));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      setError('Введите название энкаунтера');
      return;
    }
    if (monsters.length === 0) {
      setError('Добавьте хотя бы одно существо или противника в энкаунтер');
      return;
    }

    const encounterToSave: Encounter = {
      id: initialEncounter
        ? initialEncounter.id
        : `enc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      title: title.trim(),
      location: location.trim() || undefined,
      description: description.trim() || undefined,
      difficulty,
      tags,
      monsters,
      createdAt: initialEncounter ? initialEncounter.createdAt : Date.now(),
      updatedAt: Date.now(),
      soundPresetId: soundPresetId || undefined,
      soundAutoPlay: soundPresetId ? soundAutoPlay : undefined,
      soundCrossfadeSec: soundPresetId ? soundCrossfadeSec : undefined,
    };

    onSave(encounterToSave);
    onClose();
  };

  const totalEnemyCount = monsters
    .filter((m) => m.type === 'enemy')
    .reduce((acc, m) => acc + m.count, 0);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm overflow-y-auto animate-in fade-in duration-150">
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label={initialEncounter ? 'Редактировать энкаунтер' : 'Создать новый энкаунтер'}
        tabIndex={-1}
        className="bg-slate-900 border border-slate-700/80 rounded-2xl w-full max-w-3xl max-h-[92vh] flex flex-col shadow-2xl overflow-hidden my-auto focus:outline-none"
      >
        {/* Header */}
        <div className="flex items-center justify-between px-4 sm:px-6 py-3.5 sm:py-4 border-b border-slate-800 bg-slate-900/90">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-amber-500/20 text-amber-400 flex items-center justify-center font-bold">
              <Sword className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-bold text-white font-rpg tracking-wide">
                {initialEncounter ? 'Редактировать энкаунтер' : 'Создать новый энкаунтер'}
              </h2>
              <p className="text-xs text-slate-400">
                Заготовьте боевую сцену, противников и заметки заранее
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            aria-label="Закрыть"
            className="text-slate-400 hover:text-white p-1.5 rounded-lg hover:bg-slate-800 transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4 sm:space-y-5">
          {error && (
            <div className="p-3 bg-red-950/60 border border-red-800/80 rounded-xl text-red-300 text-sm">
              ⚠️ {error}
            </div>
          )}

          {/* Title & Location. 7:4 so the location placeholder is not cut off. */}
          <div className="grid grid-cols-1 gap-3 md:grid-cols-[minmax(0,7fr)_minmax(0,4fr)]">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-300 mb-1.5">
                Название встречи <span className="text-red-400">*</span>
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Засада у моста, Комната с саркофагом, Босс-файт..."
                className="w-full bg-slate-800 border border-slate-700 rounded-xl px-4 py-2.5 text-white placeholder-slate-500 focus:outline-none focus:border-amber-500 text-sm"
                autoFocus
              />
            </div>
            <div>
              <label className="flex items-center gap-1 text-xs font-semibold uppercase tracking-wider text-slate-300 mb-1.5">
                <MapPin className="w-3.5 h-3.5 text-amber-400" /> Локация
              </label>
              <input
                type="text"
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                placeholder="Подземелье, 2-й этаж"
                className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2.5 text-white placeholder-slate-500 focus:outline-none focus:border-amber-500 text-sm"
              />
            </div>
          </div>

          {/* Difficulty & Tags. Difficulty takes exactly the width its four
              buttons need, so "Смертельный" can never spill into the tag field. */}
          <div className="grid grid-cols-1 gap-x-4 gap-y-4 p-4 bg-slate-950/50 border border-slate-800/80 rounded-2xl md:grid-cols-[auto_minmax(0,1fr)]">
            {/* Difficulty */}
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-300 mb-1.5">
                Оценка сложности
              </label>
              <div className="grid grid-cols-2 gap-1.5 sm:flex sm:items-center">
                {[
                  { id: 'easy', label: 'Легкий', color: 'text-emerald-400 border-emerald-500/50' },
                  { id: 'medium', label: 'Средний', color: 'text-blue-400 border-blue-500/50' },
                  { id: 'hard', label: 'Сложный', color: 'text-amber-400 border-amber-500/50' },
                  { id: 'deadly', label: 'Смертельный', color: 'text-red-400 border-red-500/50' },
                ].map((d) => (
                  <button
                    key={d.id}
                    type="button"
                    onClick={() => setDifficulty(d.id as Encounter['difficulty'])}
                    className={`h-8 whitespace-nowrap rounded-lg border px-2 text-xs font-semibold transition ${
                      difficulty === d.id
                        ? `${d.color} bg-slate-800 ring-1 ring-amber-400 shadow`
                        : 'border-slate-800 bg-slate-900/60 text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {d.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Tags */}
            <div className="min-w-0">
              <label className="flex items-center gap-1 text-xs font-semibold uppercase tracking-wider text-slate-300 mb-1.5">
                <Tag className="w-3.5 h-3.5 text-amber-400" /> Теги / Кампания
              </label>
              <div className="flex gap-1.5">
                <input
                  type="text"
                  value={customTag}
                  onChange={(e) => setCustomTag(e.target.value)}
                  placeholder="Добавить тег..."
                  className="min-w-0 flex-1 bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-amber-500"
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleAddCustomTag(e);
                    }
                  }}
                />
                <button
                  type="button"
                  onClick={handleAddCustomTag}
                  aria-label="Добавить тег"
                  className="w-8 shrink-0 bg-slate-800 hover:bg-slate-700 border border-slate-700 rounded-lg text-xs text-slate-300"
                >
                  +
                </button>
              </div>
              {tags.length > 0 && (
                <div className="flex flex-wrap gap-1 mt-2">
                  {tags.map((t) => (
                    <span
                      key={t}
                      className="inline-flex items-center gap-0.5 pl-2 pr-0.5 py-0.5 rounded text-[11px] bg-slate-800 text-slate-300 border border-slate-700"
                    >
                      {t}
                      <button
                        type="button"
                        onClick={() => handleRemoveTag(t)}
                        aria-label={`Убрать тег ${t}`}
                        className="flex h-6 w-6 items-center justify-center rounded-full text-slate-400 hover:text-red-400 hover:bg-red-500/10"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Description & DM Tactical Notes */}
          <div>
            <label className="flex items-center gap-1 text-xs font-semibold uppercase tracking-wider text-slate-300 mb-1.5">
              <FileText className="w-3.5 h-3.5 text-amber-400" /> Заметки для Мастера (тактика, триггеры, ловушки, освещение)
            </label>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Гоблины стреляют с уступов; при потере половины сбегают в пещеру; сундук заминирован..."
              className="w-full bg-slate-800 border border-slate-700 rounded-xl p-3 text-white placeholder-slate-500 focus:outline-none focus:border-amber-500 text-xs font-mono"
            />
          </div>

          {/* Soundtrack Section: link a sound preset to this encounter */}
          <div className="p-4 bg-slate-950/50 border border-slate-800/80 rounded-2xl space-y-3">
            <div className="flex items-center gap-2">
              <Music className="w-4 h-4 text-emerald-400" />
              <h3 className="text-sm font-bold text-white uppercase tracking-wider">
                Звуковое сопровождение
              </h3>
            </div>

            {/* One row while it fits: preset (takes the spare width), crossfade, autoplay */}
            <div className="flex flex-wrap items-end gap-x-4 gap-y-3">
              <div className="min-w-[14rem] flex-1">
                <label
                  htmlFor="encounter-sound-preset"
                  className="block text-xs font-semibold uppercase tracking-wider text-slate-300 mb-1.5"
                >
                  Пресет-сцена из плеера
                </label>
                <select
                  id="encounter-sound-preset"
                  value={soundPresetId}
                  onChange={(e) => setSoundPresetId(e.target.value)}
                  className="h-9 w-full bg-slate-900 border border-slate-700 rounded-lg px-3 text-xs text-white focus:outline-none focus:border-amber-500"
                >
                  <option value="">— Без звука —</option>
                  {soundPresets.map((preset) => (
                    <option key={preset.id} value={preset.id}>
                      {preset.name} ({preset.slots.length} слот.)
                    </option>
                  ))}
                </select>
              </div>

              <label className="flex h-9 shrink-0 items-center gap-2 text-xs text-slate-300 select-none">
                <span className="text-slate-400">Кроссфейд:</span>
                <select
                  value={soundCrossfadeSec}
                  onChange={(e) => setSoundCrossfadeSec(parseFloat(e.target.value))}
                  disabled={!soundPresetId}
                  className="h-8 bg-slate-900 border border-slate-700 rounded-lg px-2 text-xs text-white focus:outline-none focus:border-amber-500 disabled:opacity-50"
                >
                  {CROSSFADE_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </label>

              <label className="flex h-9 shrink-0 cursor-pointer items-center gap-2 text-xs text-slate-300 select-none">
                <input
                  type="checkbox"
                  checked={soundAutoPlay}
                  onChange={(e) => setSoundAutoPlay(e.target.checked)}
                  disabled={!soundPresetId}
                  className="h-3.5 w-3.5 accent-amber-500"
                />
                Запускать при подготовке боя
              </label>
            </div>

            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
              <button
                type="button"
                disabled={isSnapshotting}
                onClick={async () => {
                  setIsSnapshotting(true);
                  try {
                    const created = await onCreatePresetFromMixer(
                      title.trim() ? `♪ ${title.trim()}` : 'Сцена энкаунтера'
                    );
                    if (created) {
                      setSoundPresetId(created.id);
                      setSoundAutoPlay(true);
                    }
                  } finally {
                    setIsSnapshotting(false);
                  }
                }}
                className="trk-btn self-start border-emerald-700/60 bg-emerald-900/60 hover:bg-emerald-800/60 text-emerald-300 disabled:opacity-50"
                title="Создать новый пресет из треков, загруженных в микшере прямо сейчас"
              >
                <Camera className="w-3.5 h-3.5" />
                {isSnapshotting ? 'Снимаю микшер…' : 'Снять с текущего микшера'}
              </button>
              <p className="text-[11px] text-slate-500">
                Пресет хранит до 16 слотов с громкостью, петлёй, панорамой и скоростью. Управлять
                пресетами можно на вкладке «Сцены».
              </p>
            </div>
          </div>

          {/* Monsters & Combatants Section */}
          <div className="space-y-3">
            <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center justify-between gap-2 border-b border-slate-800 pb-2">
              <div className="flex items-center gap-2">
                <Skull className="w-4 h-4 text-red-400" />
                <h3 className="text-sm font-bold text-white uppercase tracking-wider">
                  Участники встречи ({totalEnemyCount} противников)
                </h3>
              </div>
              <button
                type="button"
                onClick={handleAddCustomMonster}
                className="inline-flex h-9 shrink-0 items-center gap-1 text-xs font-semibold text-amber-400 hover:text-amber-300"
              >
                <Plus className="w-3.5 h-3.5" /> Добавить уникального NPC
              </button>
            </div>

            {/* Quick Add from Templates */}
            {templates.length > 0 && (
              <div className="p-3 bg-slate-950/60 border border-slate-800 rounded-xl flex flex-col sm:flex-row items-center gap-2">
                <span className="text-xs text-slate-400 whitespace-nowrap">
                  Из библиотеки существ:
                </span>
                <select
                  value={selectedTemplateId}
                  onChange={(e) => setSelectedTemplateId(e.target.value)}
                  className="min-w-0 flex-1 w-full sm:w-auto bg-slate-900 border border-slate-700 rounded-lg px-3 py-1.5 text-xs text-white focus:outline-none focus:border-amber-500"
                >
                  {templates.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name} {t.cr ? `[CR ${t.cr}]` : ''} {t.edition ? `(${t.edition})` : ''} (HP: {t.maxHp}, КД: {t.armorClass}, Иниц: {t.initiativeModifier >= 0 ? `+${t.initiativeModifier}` : t.initiativeModifier})
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={handleAddFromTemplate}
                  className="w-full shrink-0 whitespace-nowrap sm:w-auto px-3.5 py-1.5 bg-slate-800 hover:bg-slate-700 border border-slate-700 text-amber-400 font-bold rounded-lg text-xs transition flex items-center justify-center gap-1"
                >
                  <Plus className="w-3.5 h-3.5" /> Добавить в энкаунтер
                </button>
              </div>
            )}

            {/* Monsters List */}
            {monsters.length === 0 ? (
              <div className="text-center py-8 border border-dashed border-slate-800 rounded-xl text-slate-500 text-xs">
                Пока нет участников. Выберите существо из библиотеки выше или добавьте уникального NPC.
              </div>
            ) : (
              <div className="space-y-2">
                {monsters.map((monster) => (
                  <React.Fragment key={monster.id}>
                  <div
                    className="p-3.5 bg-slate-950/80 border border-slate-800/90 rounded-xl flex flex-col sm:flex-row sm:flex-wrap sm:items-center justify-between gap-3"
                  >
                    {/* Name & Type */}
                    <div className="min-w-[140px] sm:flex-1">
                      <input
                        type="text"
                        value={monster.name}
                        onChange={(e) => handleUpdateMonster(monster.id, { name: e.target.value })}
                        className="bg-transparent border-b border-transparent hover:border-slate-700 focus:border-amber-500 text-sm font-bold text-white focus:outline-none w-full"
                      />
                      <div className="flex items-center gap-2 mt-1">
                        <select
                          value={monster.type}
                          onChange={(e) =>
                            handleUpdateMonster(monster.id, { type: e.target.value as CreatureType })
                          }
                          className="bg-slate-900 border border-slate-800 rounded px-1.5 py-0.5 text-[10px] text-slate-300"
                        >
                          <option value="enemy">Враг</option>
                          <option value="ally">Союзник</option>
                          <option value="neutral">Нейтрал</option>
                          <option value="hazard">Окружение</option>
                        </select>
                        {monster.notes && (
                          <span
                            className="text-[11px] text-slate-500 truncate max-w-[200px]"
                            title={monster.notes}
                          >
                            {monster.notes}
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Quantity controls */}
                    <div className="flex items-center gap-1.5 bg-slate-900 border border-slate-800 rounded-lg p-1">
                      <span className="text-[10px] text-slate-500 font-semibold px-1">Кол-во:</span>
                      <button
                        type="button"
                        aria-label="Уменьшить количество"
                        onClick={() =>
                          handleUpdateMonster(monster.id, { count: Math.max(1, monster.count - 1) })
                        }
                        className="flex h-6 w-6 items-center justify-center rounded hover:bg-slate-800 text-slate-400 hover:text-white"
                      >
                        <Minus className="w-3 h-3" />
                      </button>
                      <span className="w-6 text-center font-bold text-sm text-amber-400">
                        {monster.count}
                      </span>
                      <button
                        type="button"
                        aria-label="Увеличить количество"
                        onClick={() =>
                          handleUpdateMonster(monster.id, { count: monster.count + 1 })
                        }
                        className="flex h-6 w-6 items-center justify-center rounded hover:bg-slate-800 text-slate-400 hover:text-white"
                      >
                        <Plus className="w-3 h-3" />
                      </button>
                    </div>

                    {/* Stats. A unit that wraps to its own line when the row is too narrow. */}
                    <div className="flex shrink-0 items-center gap-2 sm:ml-auto">
                      <div className="text-center">
                        <span className="block text-[9px] text-rose-400 font-semibold">HP</span>
                        <NumericInput
                          min={1}
                          value={monster.maxHp}
                          onChange={(val) => handleUpdateMonster(monster.id, { maxHp: val })}
                          className="w-12 bg-slate-900 border border-slate-800 rounded py-0.5 text-center text-xs text-white font-bold"
                        />
                      </div>
                      <div className="text-center">
                        <span className="block text-[9px] text-blue-400 font-semibold">КД</span>
                        <input
                          type="text"
                          value={monster.armorClass}
                          onChange={(e) =>
                            handleUpdateMonster(monster.id, { armorClass: e.target.value })
                          }
                          className="w-12 bg-slate-900 border border-slate-800 rounded py-0.5 text-center text-xs text-white font-bold"
                        />
                      </div>
                      <div className="text-center">
                        <span className="block text-[9px] text-amber-400 font-semibold">Иниц.</span>
                        <NumericInput
                          value={monster.initiativeModifier}
                          onChange={(val) =>
                            handleUpdateMonster(monster.id, { initiativeModifier: val })
                          }
                          className="w-12 bg-slate-900 border border-slate-800 rounded py-0.5 text-center text-xs text-white font-bold"
                        />
                      </div>

                      {/* Notes & actions toggle */}
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedMonsterId((current) =>
                            current === monster.id ? null : monster.id
                          )
                        }
                        className={`p-1.5 rounded-lg ml-1 transition ${
                          expandedMonsterId === monster.id
                            ? 'bg-amber-500/20 text-amber-300'
                            : 'text-slate-500 hover:text-amber-400 hover:bg-slate-900'
                        }`}
                        title="Заметка и действия этого экземпляра"
                      >
                        <FileText className="w-4 h-4" />
                      </button>

                      {/* Remove */}
                      <button
                        type="button"
                        onClick={() => handleRemoveMonster(monster.id)}
                        className="p-1.5 text-slate-500 hover:text-red-400 hover:bg-slate-900 rounded-lg ml-1 transition"
                        title="Удалить из встречи"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  {expandedMonsterId === monster.id && (
                    <div className="p-3.5 bg-slate-900/80 border border-slate-800 rounded-xl space-y-3">
                      <div>
                        <label className="block text-[11px] font-semibold uppercase tracking-wider text-amber-300 mb-1">
                          Заметка для этого экземпляра
                        </label>
                        <textarea
                          rows={2}
                          value={monster.notes || ''}
                          onChange={(e) =>
                            handleUpdateMonster(monster.id, { notes: e.target.value })
                          }
                          aria-label={`Заметка: ${monster.name}`}
                          placeholder="Например: «В бою сразу», «Выходит на второй раунд», «Сидят в укрытии»..."
                          className="w-full bg-slate-950 border border-slate-700 rounded-lg p-2.5 text-xs text-white placeholder-slate-600 focus:outline-none focus:border-amber-500 font-mono"
                        />
                        <p className="text-[10px] text-slate-500 mt-1">
                          Меняется только здесь и не затрагивает шаблон в бестиарии.
                        </p>
                      </div>

                      <div>
                        <label className="flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wider text-rose-300 mb-1">
                          <Sword className="w-3 h-3" /> Действия и атаки
                        </label>
                        <textarea
                          rows={3}
                          value={monster.actionsAndAttacks || ''}
                          onChange={(e) =>
                            handleUpdateMonster(monster.id, { actionsAndAttacks: e.target.value })
                          }
                          aria-label={`Действия и атаки: ${monster.name}`}
                          placeholder="Атаки, способности, реакции..."
                          className="w-full bg-slate-950 border border-slate-700 rounded-lg p-2.5 text-xs text-white placeholder-slate-600 focus:outline-none focus:border-rose-500 font-mono"
                        />
                      </div>

                      {monster.count > 1 && (
                        <button
                          type="button"
                          onClick={() => handleSplitMonster(monster.id)}
                          className="w-full sm:w-auto px-3 py-2 bg-slate-800 hover:bg-slate-700 text-amber-300 border border-slate-700 rounded-lg text-xs font-semibold transition"
                          title="Создать отдельные записи, чтобы задать каждому существу свою заметку"
                        >
                          Разделить на отдельные записи
                        </button>
                      )}
                    </div>
                  )}
                  </React.Fragment>
                ))}
              </div>
            )}
          </div>

          {/* Footer Actions */}
          <div className="flex flex-wrap items-center justify-end gap-2 pt-4 border-t border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="trk-btn border-transparent bg-transparent text-slate-400 hover:text-white hover:bg-slate-800"
            >
              Отмена
            </button>
            <button
              type="submit"
              className="trk-btn border-transparent bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-sm shadow-md"
            >
              <Sword className="w-4 h-4" />
              {initialEncounter ? 'Сохранить энкаунтер' : 'Создать энкаунтер'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
