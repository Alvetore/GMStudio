import React, { useState, useEffect } from 'react';
import { Combatant, CreatureTemplate, CreatureType, PartyMember, DiceSystem } from '../../types/combat';
import { getMaxExistingCombatantNumber } from '../../utils/combatUtils';
import { rollInitiativeForSystem } from '../../utils/dice';
import { useDialogAccessibility } from '../../utils/useDialogAccessibility';
import { NumericInput } from '../common/NumericInput';
import { X, UserPlus, Plus, Zap, Link2 } from 'lucide-react';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  templates: CreatureTemplate[];
  party?: PartyMember[];
  existingCombatants?: Combatant[];
  diceSystem: DiceSystem;
  initialAttachToCombatantId?: string | null;
  onAddCombatants: (
    combatants: Combatant[],
    options?: { attachToCombatantId?: string }
  ) => void;
}

export const AddCombatantModal: React.FC<Props> = ({
  isOpen,
  onClose,
  templates,
  party = [],
  existingCombatants = [],
  diceSystem,
  initialAttachToCombatantId = null,
  onAddCombatants,
}) => {
  const [mode, setMode] = useState<'template' | 'party' | 'custom'>('template');
  const [selectedTemplateId, setSelectedTemplateId] = useState<string>('');
  const [selectedPartyId, setSelectedPartyId] = useState<string>('');
  const [count, setCount] = useState<number>(1);
  const [formError, setFormError] = useState('');

  // Sync selected IDs whenever modal opens or lists change
  useEffect(() => {
    if (templates.length > 0) {
      if (!selectedTemplateId || !templates.some((t) => t.id === selectedTemplateId)) {
        setSelectedTemplateId(templates[0].id);
      }
    }
    if (party.length > 0) {
      if (!selectedPartyId || !party.some((p) => p.id === selectedPartyId)) {
        setSelectedPartyId(party[0].id);
      }
    }
  }, [isOpen, templates, party, selectedTemplateId, selectedPartyId]);

  // The default 'template' tab is unusable with an empty bestiary: its submit
  // path silently does nothing. Switch to a workable mode on open.
  useEffect(() => {
    if (!isOpen) return;
    if (mode === 'template' && templates.length === 0) {
      setMode(party.length > 0 ? 'party' : 'custom');
    }
  }, [isOpen, mode, templates.length, party.length]);

  // Custom fields
  const [customName, setCustomName] = useState('');
  const [customType, setCustomType] = useState<CreatureType>('enemy');
  const [customHp, setCustomHp] = useState<number>(15);
  const [customAc, setCustomAc] = useState<string>('13');
  const [customInitMod, setCustomInitMod] = useState<number>(0);
  const [customNotes, setCustomNotes] = useState('');

  // Initiative roll mode & grouping
  const [initMode, setInitMode] = useState<'auto' | 'manual'>('auto');
  const [manualInitVal, setManualInitVal] = useState<number>(10);
  const [attachToCombatantId, setAttachToCombatantId] = useState<string>('');
  const [groupCreatedTogether, setGroupCreatedTogether] = useState<boolean>(false);

  // Reset transient form fields whenever the modal opens.
  useEffect(() => {
    if (!isOpen) return;
    setCount(1);
    setCustomName('');
    setCustomType(initialAttachToCombatantId ? 'ally' : 'enemy');
    setCustomHp(15);
    setCustomAc('13');
    setCustomInitMod(0);
    setCustomNotes('');
    setManualInitVal(10);
    setFormError('');
    setInitMode(diceSystem === 'manual' ? 'manual' : 'auto');
    setAttachToCombatantId(initialAttachToCombatantId || '');
    setGroupCreatedTogether(false);
    if (initialAttachToCombatantId) {
      setMode(templates.length > 0 ? 'template' : 'custom');
    }
  }, [isOpen, diceSystem, initialAttachToCombatantId, templates.length]);

  const dialogRef = useDialogAccessibility(isOpen, onClose);

  if (!isOpen) return null;

  const attachTarget = attachToCombatantId
    ? existingCombatants.find((c) => c.id === attachToCombatantId) ?? null
    : null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    const newCombatants: Combatant[] = [];
    const effectiveInitMode = diceSystem === 'manual' ? 'manual' : initMode;
    const shouldLinkBatch = !attachTarget && count > 1 && groupCreatedTogether;
    const batchGroupId = shouldLinkBatch
      ? `grp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
      : undefined;

    if (mode === 'template') {
      const targetId = selectedTemplateId || (templates.length > 0 ? templates[0].id : '');
      const tpl = templates.find((t) => t.id === targetId) || templates[0];
      if (!tpl) return;

      const maxExisting = getMaxExistingCombatantNumber(existingCombatants, tpl.name);
      const sharedBatchInit = shouldLinkBatch
        ? effectiveInitMode === 'manual'
          ? manualInitVal
          : rollInitiativeForSystem(diceSystem, tpl.initiativeModifier).total
        : undefined;
      for (let i = 1; i <= count; i++) {
        const num = maxExisting + i;
        const name = maxExisting > 0 || count > 1 ? `${tpl.name} ${num}` : tpl.name;
        const initVal = attachTarget
          ? attachTarget.initiative
          : sharedBatchInit !== undefined
          ? sharedBatchInit
          : effectiveInitMode === 'manual'
          ? manualInitVal
          : rollInitiativeForSystem(diceSystem, tpl.initiativeModifier).total;

        newCombatants.push({
          id: `combatant-${Date.now()}-${Math.random().toString(36).slice(2, 6)}-${i}`,
          name,
          type: attachTarget?.type === 'player' ? 'ally' : tpl.type,
          initiative: initVal,
          initiativeModifier: tpl.initiativeModifier,
          hp: {
            current: tpl.maxHp,
            max: tpl.maxHp,
            temp: 0,
          },
          armorClass: tpl.armorClass,
          conditions: [],
          notes: tpl.notes,
          actionsAndAttacks: tpl.actionsAndAttacks,
          statblock: tpl.statblock,
          catalogId: tpl.catalogId,
          cr: tpl.cr,
          sourceUrl: tpl.sourceUrl,
          notesVisibleByDefault: Boolean(tpl.notesVisibleByDefault),
          isDefeated: false,
          isDelayed: false,
          templateId: tpl.id,
          initiativeGroupId: batchGroupId,
        });
      }
    } else if (mode === 'party') {
      const targetId = selectedPartyId || (party.length > 0 ? party[0].id : '');
      const hero = party.find((p) => p.id === targetId) || party[0];
      if (!hero) return;

      const maxExisting = getMaxExistingCombatantNumber(existingCombatants, hero.name);
      const sharedBatchInit = shouldLinkBatch
        ? effectiveInitMode === 'manual'
          ? manualInitVal
          : rollInitiativeForSystem(diceSystem, hero.initiativeModifier).total
        : undefined;
      for (let i = 1; i <= count; i++) {
        const num = maxExisting + i;
        const name = maxExisting > 0 || count > 1 ? `${hero.name} ${num}` : hero.name;
        const initVal = attachTarget
          ? attachTarget.initiative
          : sharedBatchInit !== undefined
          ? sharedBatchInit
          : effectiveInitMode === 'manual'
          ? manualInitVal
          : rollInitiativeForSystem(diceSystem, hero.initiativeModifier).total;

        newCombatants.push({
          id: `hero-${hero.id}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}-${i}`,
          name,
          type: 'player',
          initiative: initVal,
          initiativeModifier: hero.initiativeModifier,
          hp: {
            current: hero.currentHp,
            max: hero.maxHp,
            temp: 0,
          },
          armorClass: hero.armorClass,
          conditions: [],
          notes: hero.notes || '',
          isDefeated: hero.currentHp <= 0,
          isDelayed: false,
          sourcePartyMemberId: hero.id,
          initiativeGroupId: batchGroupId,
        });
      }
    } else {
      const trimmedCustomName = customName.trim();
      if (!trimmedCustomName) {
        setFormError('Введите имя участника');
        return;
      }

      const maxExisting = getMaxExistingCombatantNumber(existingCombatants, trimmedCustomName);
      const sharedBatchInit = shouldLinkBatch
        ? effectiveInitMode === 'manual'
          ? manualInitVal
          : rollInitiativeForSystem(diceSystem, customInitMod).total
        : undefined;
      for (let i = 1; i <= count; i++) {
        const num = maxExisting + i;
        const name =
          maxExisting > 0 || count > 1 ? `${trimmedCustomName} ${num}` : trimmedCustomName;
        const initVal = attachTarget
          ? attachTarget.initiative
          : sharedBatchInit !== undefined
          ? sharedBatchInit
          : effectiveInitMode === 'manual'
          ? manualInitVal
          : rollInitiativeForSystem(diceSystem, customInitMod).total;

        newCombatants.push({
          id: `combatant-${Date.now()}-${Math.random().toString(36).slice(2, 6)}-${i}`,
          name,
          type: customType,
          initiative: initVal,
          initiativeModifier: customInitMod,
          hp: {
            current: customHp,
            max: customHp,
            temp: 0,
          },
          armorClass: customAc.trim() || '10',
          conditions: [],
          notes: customNotes.trim(),
          isDefeated: false,
          isDelayed: false,
          initiativeGroupId: batchGroupId,
        });
      }
    }

    onAddCombatants(
      newCombatants,
      attachTarget ? { attachToCombatantId: attachTarget.id } : undefined
    );
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-in fade-in duration-150">
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label="Добавить участника в бой"
        tabIndex={-1}
        className="bg-slate-900 border border-slate-700/80 rounded-2xl w-full max-w-md shadow-2xl overflow-hidden focus:outline-none"
      >
        {/* Header */}
        <div className="flex items-center justify-between px-4 sm:px-5 py-3.5 sm:py-4 border-b border-slate-800 bg-slate-900/90">
          <div className="flex items-center gap-2">
            <UserPlus className="w-5 h-5 text-amber-400" />
            <h3 className="text-sm sm:text-base font-bold text-white font-rpg">Добавить участника в бой</h3>
          </div>
          <button
            onClick={onClose}
            aria-label="Закрыть"
            className="text-slate-400 hover:text-white p-1 rounded-lg hover:bg-slate-800"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-4 sm:p-5 space-y-3.5 sm:space-y-4">
          {formError && (
            <div className="p-2.5 bg-red-950/60 border border-red-800/80 rounded-xl text-red-300 text-xs">
              ⚠️ {formError}
            </div>
          )}
          {/* Mode Switch (3 options: template, party, custom) */}
          <div className="grid grid-cols-3 gap-1.5 bg-slate-950 p-1 rounded-xl border border-slate-800">
            <button
              type="button"
              onClick={() => setMode('template')}
              disabled={templates.length === 0}
              className={`py-1.5 rounded-lg text-xs font-semibold transition ${
                mode === 'template'
                  ? 'bg-amber-500 text-slate-950 shadow'
                  : 'text-slate-400 hover:text-white disabled:opacity-40'
              }`}
            >
              Бестиарий
            </button>
            <button
              type="button"
              onClick={() => setMode('party')}
              disabled={party.length === 0}
              className={`py-1.5 rounded-lg text-xs font-semibold transition ${
                mode === 'party'
                  ? 'bg-blue-500 text-white shadow'
                  : 'text-slate-400 hover:text-white disabled:opacity-40'
              }`}
            >
              <span className="hidden min-[360px]:inline">Герой партии</span>
              <span className="min-[360px]:hidden">Герой</span>
            </button>
            <button
              type="button"
              onClick={() => setMode('custom')}
              className={`py-1.5 rounded-lg text-xs font-semibold transition ${
                mode === 'custom' ? 'bg-amber-500 text-slate-950 shadow' : 'text-slate-400 hover:text-white'
              }`}
            >
              Вручную
            </button>
          </div>

          {/* Mode 1: Template */}
          {mode === 'template' && (
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
                Выберите существо из бестиария
              </label>
              <select
                value={selectedTemplateId}
                onChange={(e) => setSelectedTemplateId(e.target.value)}
                className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-amber-500"
              >
                {templates.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name} {t.cr ? `[CR ${t.cr}]` : ''} {t.edition ? `(${t.edition})` : ''} — HP: {t.maxHp}, КД: {t.armorClass}
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Mode 2: Party */}
          {mode === 'party' && (
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
                Выберите персонажа игрока
              </label>
              <select
                value={selectedPartyId}
                onChange={(e) => setSelectedPartyId(e.target.value)}
                className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-blue-500"
              >
                {party.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} {p.playerName ? `(${p.playerName})` : ''} — HP: {p.currentHp}/{p.maxHp}, КД: {p.armorClass}
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Mode 3: Custom */}
          {mode === 'custom' && (
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1">
                  Имя участника
                </label>
                <input
                  type="text"
                  value={customName}
                  onChange={(e) => setCustomName(e.target.value)}
                  placeholder="Разбойник, Призванный волк..."
                  className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-amber-500"
                  required
                />
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block text-[11px] text-rose-400 font-semibold mb-1">HP</label>
                  <NumericInput
                    min={1}
                    value={customHp}
                    onChange={setCustomHp}
                    className="w-full bg-slate-800 border border-slate-700 rounded-lg p-1.5 text-center text-xs text-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-blue-400 font-semibold mb-1">КД</label>
                  <input
                    type="text"
                    value={customAc}
                    onChange={(e) => setCustomAc(e.target.value)}
                    className="w-full bg-slate-800 border border-slate-700 rounded-lg p-1.5 text-center text-xs text-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-amber-400 font-semibold mb-1">Иниц. мод</label>
                  <NumericInput
                    value={customInitMod}
                    onChange={setCustomInitMod}
                    className="w-full bg-slate-800 border border-slate-700 rounded-lg p-1.5 text-center text-xs text-white"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] text-slate-400 font-semibold mb-1">Тип</label>
                <div className="grid grid-cols-5 gap-1">
                  {(
                    [
                      { id: 'player', label: 'Игрок' },
                      { id: 'enemy', label: 'Враг' },
                      { id: 'ally', label: 'Союзник' },
                      { id: 'neutral', label: 'Нейтрал' },
                      { id: 'hazard', label: 'Событие' },
                    ] as const
                  ).map((typeOption) => (
                    <button
                      key={typeOption.id}
                      type="button"
                      onClick={() => setCustomType(typeOption.id)}
                      className={`py-1 rounded-lg text-[10px] font-semibold border transition ${
                        customType === typeOption.id
                          ? 'bg-amber-500 text-slate-950 border-amber-500'
                          : 'bg-slate-800 text-slate-400 border-slate-700 hover:text-white'
                      }`}
                    >
                      {typeOption.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-[11px] text-slate-400 font-semibold mb-1">
                  Заметки и способности
                </label>
                <textarea
                  rows={2}
                  value={customNotes}
                  onChange={(e) => setCustomNotes(e.target.value)}
                  placeholder="Атаки, сопротивления, особенности..."
                  className="w-full bg-slate-800 border border-slate-700 rounded-lg p-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-amber-500"
                />
              </div>
            </div>
          )}

          {/* Count */}
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
              Количество <span className="normal-case tracking-normal text-slate-500">(шт.)</span>
            </label>
            <div className="flex items-center gap-2">
              {[1, 2, 3, 4].map((num) => (
                <button
                  key={num}
                  type="button"
                  onClick={() => setCount(num)}
                  className={`py-1.5 px-3 rounded-lg text-xs font-bold border transition ${
                    count === num
                      ? 'border-amber-500 bg-amber-500/20 text-amber-300'
                      : 'border-slate-800 bg-slate-800 text-slate-400 hover:text-white'
                  }`}
                >
                  ×{num}
                </button>
              ))}
              <NumericInput
                min={1}
                max={50}
                value={count}
                onChange={setCount}
                className="w-16 bg-slate-800 border border-slate-700 rounded-lg py-1 px-2 text-center text-xs text-white"
              />
            </div>
          </div>

          {/* Initiative Group / Summon Link */}
          {existingCombatants.length > 0 && mode !== 'party' && (
            <div className="p-3 bg-slate-950/60 rounded-xl border border-slate-800 space-y-1.5">
              <label
                htmlFor="attach-initiative-group"
                className="text-xs font-semibold uppercase tracking-wider text-cyan-300 flex items-center gap-1.5"
              >
                <Link2 className="w-3.5 h-3.5" />
                Группа инициативы / призыв
              </label>
              <select
                id="attach-initiative-group"
                value={attachToCombatantId}
                onChange={(e) => setAttachToCombatantId(e.target.value)}
                className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-cyan-500"
              >
                <option value="">Без привязки (отдельная инициатива)</option>
                {existingCombatants.map((existing) => (
                  <option key={existing.id} value={existing.id}>
                    {existing.type === 'player'
                      ? `После героя: ${existing.name} (иниц. ${existing.initiative})`
                      : `В группу с: ${existing.name} (иниц. ${existing.initiative})`}
                  </option>
                ))}
              </select>
              {attachTarget && (
                <p className="text-[11px] text-cyan-300/90">
                  {attachTarget.type === 'player'
                    ? `Ходит в инициативу героя (${attachTarget.initiative}) сразу после него.`
                    : `Войдёт в общую группу с «${attachTarget.name}» (иниц. ${attachTarget.initiative}).`}
                </p>
              )}
            </div>
          )}

          {/* Initiative Selection */}
          {!attachTarget && (
          <div className="p-3 bg-slate-950/60 rounded-xl border border-slate-800 space-y-2.5">
            <div className="flex flex-col min-[360px]:flex-row min-[360px]:items-center min-[360px]:justify-between gap-2">
              <label className="text-xs font-semibold uppercase tracking-wider text-slate-300 flex items-center gap-1.5">
                <Zap className="w-3.5 h-3.5 text-amber-400" />
                Инициатива
              </label>

              <div className="flex bg-slate-900 border border-slate-800 rounded-lg p-0.5 text-xs">
                <button
                  type="button"
                  onClick={() => setInitMode('auto')}
                  disabled={diceSystem === 'manual'}
                  title={
                    diceSystem === 'manual'
                      ? 'В ручном режиме инициатива вводится вручную'
                      : 'Бросить инициативу автоматически'
                  }
                  className={`px-2.5 py-1 rounded-md font-semibold transition disabled:opacity-40 disabled:cursor-not-allowed ${
                    initMode === 'auto'
                      ? 'bg-amber-500 text-slate-950 shadow-sm'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  🎲 Авто-бросок
                </button>
                <button
                  type="button"
                  onClick={() => setInitMode('manual')}
                  className={`px-2.5 py-1 rounded-md font-semibold transition ${
                    initMode === 'manual'
                      ? 'bg-amber-500 text-slate-950 shadow-sm'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  ✍️ Вручную
                </button>
              </div>
            </div>

            {initMode === 'auto' ? (
              <p className="text-[11px] text-slate-400">
                Инициатива будет брошена автоматически по системе {diceSystem}.
              </p>
            ) : (
              <div className="flex items-center gap-2">
                <label className="text-xs text-slate-400">Точное значение:</label>
                <NumericInput
                  value={manualInitVal}
                  onChange={setManualInitVal}
                  className="w-20 bg-slate-900 border border-slate-700 rounded-lg py-1 px-2 text-center text-sm font-bold text-white focus:outline-none focus:border-amber-500"
                />
              </div>
            )}

            {count > 1 && (
              <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer pt-1 border-t border-slate-800/80">
                <input
                  type="checkbox"
                  checked={groupCreatedTogether}
                  onChange={(e) => setGroupCreatedTogether(e.target.checked)}
                  className="accent-cyan-400 rounded"
                />
                <span>Объединить всех ({count}) в одну группу инициативы</span>
              </label>
            )}
          </div>
          )}

          {/* Submit */}
          <div className="pt-2 flex items-center justify-end gap-3 border-t border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl text-slate-400 hover:text-white text-xs"
            >
              Отмена
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs transition flex items-center gap-1.5 shadow"
            >
              <Plus className="w-3.5 h-3.5" /> Добавить в бой
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
