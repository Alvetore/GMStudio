import React, { useEffect, useState } from 'react';
import { Combatant, CombatStatblock, CreatureTemplate, PartyMember } from '../../types/combat';
import { getCreatureTypeMeta } from '../../utils/creatureType';
import { parseDiceFormula, rollD20WithModifier } from '../../utils/dice';
import {
  ABILITY_META,
  extractStatblockFromCatalogMonster,
  getStatblockSections,
  ParsedActionSection,
  parseModifierChips,
} from '../../utils/statblock';
import { findMonsterByUrlOrSlug } from '../../utils/monsterParser';
import { useDialogAccessibility } from '../../utils/useDialogAccessibility';
import { RollableText } from './RollableText';
import {
  AlertTriangle,
  BookOpen,
  Dices,
  ExternalLink,
  Eye,
  FileText,
  Footprints,
  Heart,
  Loader2,
  RotateCw,
  Shield,
  ShieldAlert,
  Sparkles,
  Swords,
  User,
  X,
  Zap,
} from 'lucide-react';

interface RollResult {
  id: string;
  label: string;
  text: string;
  total: number;
  rerun: () => void;
}

interface StatblockPanelProps {
  combatant: Combatant;
  linkedTemplate?: CreatureTemplate;
  linkedPartyMember?: PartyMember;
  onLogRoll?: (message: string) => void;
  onAdjustHp?: (combatant: Combatant) => void;
  onAddCondition?: (combatant: Combatant) => void;
  onClose?: () => void;
  isActiveTurn?: boolean;
}

const catalogCache = new Map<string, CombatStatblock>();

function formatMod(mod: number): string {
  return mod >= 0 ? `+${mod}` : `${mod}`;
}

export const CombatantStatblockPanel: React.FC<StatblockPanelProps> = ({
  combatant,
  linkedTemplate,
  linkedPartyMember,
  onLogRoll,
  onAdjustHp,
  onAddCondition,
  onClose,
  isActiveTurn = false,
}) => {
  const baseStatblock = combatant.statblock ?? linkedTemplate?.statblock;
  const sourceUrl = combatant.sourceUrl ?? linkedTemplate?.sourceUrl;
  const hasSpecificMonsterUrl = Boolean(
    sourceUrl && /^https?:\/\/(?:next|5e14)\.dnd\.su\/bestiary\/[^/]+/i.test(sourceUrl)
  );

  const [resolvedCatalogStatblock, setResolvedCatalogStatblock] = useState<CombatStatblock | null>(
    () => (sourceUrl ? catalogCache.get(sourceUrl) ?? null : null)
  );
  const [isLoadingStatblock, setIsLoadingStatblock] = useState(false);
  const [activeSectionFilter, setActiveSectionFilter] = useState<ParsedActionSection['id'] | 'all'>(
    'all'
  );
  const [lastRoll, setLastRoll] = useState<RollResult | null>(null);

  useEffect(() => {
    setActiveSectionFilter('all');
  }, [combatant.id]);

  // Lazily enrich legacy saved combatants/templates that only store a dnd.su monster URL.
  useEffect(() => {
    if (baseStatblock || !hasSpecificMonsterUrl || !sourceUrl) {
      setResolvedCatalogStatblock(null);
      setIsLoadingStatblock(false);
      return;
    }

    const cached = catalogCache.get(sourceUrl);
    if (cached) {
      setResolvedCatalogStatblock(cached);
      setIsLoadingStatblock(false);
      return;
    }

    let cancelled = false;
    setIsLoadingStatblock(true);

    void findMonsterByUrlOrSlug(sourceUrl)
      .then((result) => {
        if (cancelled) return;
        if (result) {
          const extracted = extractStatblockFromCatalogMonster(result.monster);
          catalogCache.set(sourceUrl, extracted);
          setResolvedCatalogStatblock(extracted);
        }
      })
      .catch(() => undefined)
      .finally(() => {
        if (!cancelled) setIsLoadingStatblock(false);
      });

    return () => {
      cancelled = true;
    };
  }, [baseStatblock, hasSpecificMonsterUrl, sourceUrl]);

  const statblock = baseStatblock ?? resolvedCatalogStatblock ?? undefined;
  const sections = getStatblockSections(statblock, combatant.actionsAndAttacks);
  const visibleSections =
    activeSectionFilter === 'all'
      ? sections
      : sections.filter((section) => section.id === activeSectionFilter);

  const typeMeta = getCreatureTypeMeta(combatant.type);
  const savingThrowChips = parseModifierChips(statblock?.savingThrows);
  const skillChips = parseModifierChips(statblock?.skills);

  const performDiceRoll = (formula: string, contextLabel?: string) => {
    const res = parseDiceFormula(formula);
    if (!res) return;
    const prefix = contextLabel ? `${combatant.name} • ${contextLabel}` : combatant.name;
    const logText = `${prefix}: ${res.text}`;
    setLastRoll({
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      label: contextLabel || formula,
      text: res.text,
      total: res.total,
      rerun: () => performDiceRoll(formula, contextLabel),
    });
    onLogRoll?.(logText);
  };

  const performD20Roll = (modifier: number, contextLabel?: string) => {
    const res = rollD20WithModifier(modifier, contextLabel);
    const prefix = contextLabel ? `${combatant.name} • ${contextLabel}` : combatant.name;
    const logText = `${prefix}: d20 (${res.roll}) ${formatMod(modifier)} = ${res.total}`;
    setLastRoll({
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      label: contextLabel || `d20 ${formatMod(modifier)}`,
      text: `d20 (${res.roll}) ${formatMod(modifier)}`,
      total: res.total,
      rerun: () => performD20Roll(modifier, contextLabel),
    });
    onLogRoll?.(logText);
  };

  const hasDefenseTags = Boolean(
    statblock?.damageVulnerabilities ||
      statblock?.damageResistances ||
      statblock?.damageImmunities ||
      statblock?.conditionImmunities
  );
  const effectiveCr = combatant.cr || linkedTemplate?.cr;
  const isPlayer = combatant.type === 'player' || Boolean(linkedPartyMember);
  const partyNotes = linkedPartyMember?.notes?.trim() || '';
  const combatNotes = combatant.notes?.trim() || '';
  const hasDistinctCombatNotes = Boolean(partyNotes && combatNotes && partyNotes !== combatNotes);
  const primaryPlayerNotes = isPlayer ? (partyNotes || combatNotes) : '';
  const hasPlayerInfo = Boolean(
    isPlayer &&
      (linkedPartyMember?.playerName ||
        linkedPartyMember?.passivePerception !== undefined ||
        primaryPlayerNotes)
  );

  return (
    <div className="bg-slate-900/90 border border-slate-800 rounded-2xl shadow-xl overflow-hidden flex flex-col max-h-[calc(100dvh-7.5rem)]">
      {linkedPartyMember?.color && (
        <div className="h-1 w-full shrink-0" style={{ backgroundColor: linkedPartyMember.color }} />
      )}
      {/* Header */}
      <div className="px-4 py-3 border-b border-slate-800 bg-slate-950/60 flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 flex-wrap mb-1">
            {isActiveTurn && (
              <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wider bg-amber-500 text-slate-950">
                Сейчас ходит
              </span>
            )}
            <span
              className={`px-1.5 py-0.5 rounded text-[10px] font-bold uppercase border ${typeMeta.badgeCls}`}
            >
              {typeMeta.combatLabel}
            </span>
            {effectiveCr && (
              <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-amber-500/15 text-amber-300 border border-amber-500/30">
                CR {effectiveCr}
              </span>
            )}
            {(statblock?.size || statblock?.category) && (
              <span className="text-[11px] text-slate-400">
                {[statblock.size, statblock.category].filter(Boolean).join(' ')}
              </span>
            )}
          </div>

          <h3 className="text-base font-bold text-white font-rpg truncate flex items-center gap-1.5">
            {isPlayer ? (
              <User className="w-4 h-4 text-blue-400 shrink-0" />
            ) : (
              <BookOpen className="w-4 h-4 text-amber-400 shrink-0" />
            )}
            <span className="truncate">{combatant.name}</span>
          </h3>
          {linkedPartyMember?.playerName && (
            <div className="text-[11px] text-slate-400 truncate">
              Игрок: <span className="text-slate-200 font-medium">{linkedPartyMember.playerName}</span>
            </div>
          )}
          {linkedTemplate?.englishName && (
            <div className="text-[11px] text-slate-400 italic truncate">
              {linkedTemplate.englishName}
              {statblock?.alignment ? ` • ${statblock.alignment}` : ''}
            </div>
          )}
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {sourceUrl && (
            <a
              href={sourceUrl}
              target="_blank"
              rel="noopener noreferrer"
              title="Открыть на dnd.su"
              aria-label="Открыть на dnd.su"
              className="p-1.5 text-slate-400 hover:text-amber-400 rounded-lg hover:bg-slate-800 transition"
            >
              <ExternalLink className="w-4 h-4" />
            </a>
          )}
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Закрыть панель статблока"
              title="Скрыть панель"
              className="p-1.5 text-slate-400 hover:text-white rounded-lg hover:bg-slate-800 transition"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Scrollable Body */}
      <div className="p-3.5 sm:p-4 overflow-y-auto space-y-3.5 text-xs">
        {/* Live Roll Result Toast inside panel */}
        {lastRoll && (
          <div className="p-2.5 rounded-xl bg-amber-500/15 border border-amber-500/40 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <Dices className="w-4 h-4 text-amber-400 shrink-0" />
              <div className="min-w-0">
                <div className="text-[10px] text-amber-300 font-semibold truncate">
                  {lastRoll.label}
                </div>
                <div className="text-xs text-white font-mono truncate">
                  {lastRoll.text} ={' '}
                  <span className="text-sm font-extrabold text-amber-300">{lastRoll.total}</span>
                </div>
              </div>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={lastRoll.rerun}
                title="Перебросить"
                aria-label="Перебросить"
                className="p-1.5 rounded-lg bg-slate-900/70 hover:bg-slate-800 text-amber-300 transition"
              >
                <RotateCw className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setLastRoll(null)}
                title="Скрыть результат"
                aria-label="Скрыть результат броска"
                className="p-1.5 rounded-lg text-slate-400 hover:text-white transition"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}

        {/* Quick Combat Stats Bar */}
        <div className="grid grid-cols-3 gap-2 p-2.5 bg-slate-950/70 rounded-xl border border-slate-800 text-center">
          <button
            type="button"
            onClick={() => onAdjustHp?.(combatant)}
            disabled={!onAdjustHp}
            className="p-1 rounded-lg hover:bg-slate-900/80 transition disabled:cursor-default"
            title={onAdjustHp ? 'Открыть урон/лечение' : undefined}
          >
            <div className="text-[10px] font-semibold text-rose-400 flex items-center justify-center gap-1">
              <Heart className="w-3 h-3" /> HP
            </div>
            <div className="text-sm font-bold text-white">
              {combatant.hp.current}/{combatant.hp.max}
              {combatant.hp.temp > 0 && (
                <span className="text-cyan-400 text-[11px] ml-1">+{combatant.hp.temp}</span>
              )}
            </div>
          </button>

          <div className="p-1 border-x border-slate-800/80">
            <div className="text-[10px] font-semibold text-blue-400 flex items-center justify-center gap-1">
              <Shield className="w-3 h-3" /> КД
            </div>
            <div className="text-sm font-bold text-white">{combatant.armorClass}</div>
            {statblock?.acNote && (
              <div className="text-[10px] text-slate-400 truncate" title={statblock.acNote}>
                {statblock.acNote}
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => performD20Roll(combatant.initiativeModifier, 'Проверка инициативы')}
            className="p-1 rounded-lg hover:bg-slate-900/80 transition"
            title="Бросить d20 + модификатор инициативы"
          >
            <div className="text-[10px] font-semibold text-amber-400 flex items-center justify-center gap-1">
              <Zap className="w-3 h-3" /> Иниц.
            </div>
            <div className="text-sm font-bold text-white">
              {combatant.initiative}{' '}
              <span className="text-[11px] text-slate-400">
                ({formatMod(combatant.initiativeModifier)})
              </span>
            </div>
          </button>
        </div>

        {/* Speed, Passive Perception & Quick Action Buttons */}
        {(statblock?.speed || linkedPartyMember?.passivePerception !== undefined || onAddCondition) && (
          <div className="flex items-center justify-between gap-2 flex-wrap px-2.5 py-2 rounded-xl bg-slate-950/50 border border-slate-800/80">
            <div className="flex items-center gap-3 flex-wrap">
              {statblock?.speed && (
                <div className="flex items-center gap-1.5 text-emerald-300 font-medium">
                  <Footprints className="w-3.5 h-3.5 shrink-0" />
                  <span>{statblock.speed}</span>
                </div>
              )}
              {linkedPartyMember?.passivePerception !== undefined &&
                String(linkedPartyMember.passivePerception).trim() !== '' && (
                  <div className="flex items-center gap-1.5 text-emerald-300 font-medium">
                    <Eye className="w-3.5 h-3.5 shrink-0" />
                    <span>
                      Пассив. восприятие:{' '}
                      <strong className="text-white">{linkedPartyMember.passivePerception}</strong>
                    </span>
                  </div>
                )}
            </div>
            {onAddCondition && (
              <button
                type="button"
                onClick={() => onAddCondition(combatant)}
                className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-fuchsia-300 border border-slate-700 text-[11px] font-semibold transition flex items-center gap-1"
              >
                <Sparkles className="w-3 h-3" /> + Статус
              </button>
            )}
          </div>
        )}

        {/* Player Dossier / DM Notes */}
        {isPlayer && primaryPlayerNotes && (
          <div className="p-3 rounded-xl bg-blue-950/25 border border-blue-800/40 space-y-1.5 leading-relaxed">
            <div className="text-[10px] font-bold uppercase tracking-wider text-blue-300 flex items-center gap-1.5">
              <FileText className="w-3.5 h-3.5" />
              Информация о персонаже
            </div>
            <div className="text-slate-200 whitespace-pre-line">
              <RollableText
                text={primaryPlayerNotes}
                abilityName="Способность героя"
                onRollDice={performDiceRoll}
                onRollAttack={performD20Roll}
              />
            </div>
          </div>
        )}

        {isPlayer && hasDistinctCombatNotes && (
          <div className="p-2.5 rounded-xl bg-amber-950/20 border border-amber-800/35 space-y-1 leading-relaxed">
            <div className="text-[10px] font-bold uppercase tracking-wider text-amber-300 flex items-center gap-1.5">
              <FileText className="w-3.5 h-3.5" />
              Заметки в бою
            </div>
            <div className="text-slate-300 whitespace-pre-line">
              <RollableText
                text={combatNotes}
                abilityName="Заметка"
                onRollDice={performDiceRoll}
                onRollAttack={performD20Roll}
              />
            </div>
          </div>
        )}

        {/* Loading indicator for legacy sourceUrl enrichment */}
        {isLoadingStatblock && (
          <div className="flex items-center justify-center gap-2 py-4 text-slate-400">
            <Loader2 className="w-4 h-4 animate-spin text-amber-400" />
            <span>Подгружаем полный статблок из каталога…</span>
          </div>
        )}

        {/* 6 Ability Scores */}
        {statblock?.stats && (
          <div className="grid grid-cols-6 gap-1 p-2 bg-slate-950/50 rounded-xl border border-slate-800/70 text-center">
            {ABILITY_META.map((stat) => {
              const score = statblock.stats![stat.key];
              const mod = Math.floor((score - 10) / 2);
              return (
                <button
                  key={stat.key}
                  type="button"
                  onClick={() => performD20Roll(mod, `Проверка ${stat.label}`)}
                  title={`Бросить проверку ${stat.label} (d20 ${formatMod(mod)})`}
                  className="p-1.5 rounded-lg bg-slate-900/90 hover:bg-slate-800 border border-slate-800 hover:border-amber-500/50 transition cursor-pointer"
                >
                  <div className="text-[9px] text-slate-400 font-bold">{stat.label}</div>
                  <div className="text-xs font-bold text-white">{score}</div>
                  <div className="text-[10px] text-amber-400 font-bold">{formatMod(mod)}</div>
                </button>
              );
            })}
          </div>
        )}

        {/* Critical Defenses (Vulnerabilities / Resistances / Immunities) */}
        {hasDefenseTags && (
          <div className="space-y-1.5 p-2.5 rounded-xl bg-slate-950/60 border border-slate-800/80">
            {statblock?.damageVulnerabilities && (
              <div className="flex items-start gap-1.5 text-rose-300">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                <span>
                  <strong className="text-rose-200">Уязвимость (×2):</strong>{' '}
                  {statblock.damageVulnerabilities}
                </span>
              </div>
            )}
            {statblock?.damageResistances && (
              <div className="flex items-start gap-1.5 text-blue-300">
                <Shield className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                <span>
                  <strong className="text-blue-200">Сопротивление (÷2):</strong>{' '}
                  {statblock.damageResistances}
                </span>
              </div>
            )}
            {statblock?.damageImmunities && (
              <div className="flex items-start gap-1.5 text-emerald-300">
                <ShieldAlert className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                <span>
                  <strong className="text-emerald-200">Иммунитет к урону:</strong>{' '}
                  {statblock.damageImmunities}
                </span>
              </div>
            )}
            {statblock?.conditionImmunities && (
              <div className="flex items-start gap-1.5 text-amber-300">
                <ShieldAlert className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                <span>
                  <strong className="text-amber-200">Иммунитет к состояниям:</strong>{' '}
                  {statblock.conditionImmunities}
                </span>
              </div>
            )}
          </div>
        )}

        {/* Saves, Skills, Senses, Languages */}
        {(statblock?.savingThrows ||
          statblock?.skills ||
          statblock?.senses ||
          statblock?.languages) && (
          <div className="space-y-2 p-2.5 rounded-xl bg-slate-950/40 border border-slate-800/70">
            {statblock.savingThrows && (
              <div>
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block mb-1">
                  Спасброски
                </span>
                {savingThrowChips.length > 0 ? (
                  <div className="flex flex-wrap gap-1">
                    {savingThrowChips.map((chip) => (
                      <button
                        key={chip.label}
                        type="button"
                        onClick={() => performD20Roll(chip.modifier, `Спасбросок ${chip.label}`)}
                        className="px-2 py-0.5 rounded-md bg-slate-900 hover:bg-slate-800 border border-slate-700 hover:border-amber-500/50 text-slate-200 font-semibold transition"
                        title={`Бросить спасбросок ${chip.label}`}
                      >
                        {chip.label}{' '}
                        <span className="text-amber-300 font-mono">
                          {formatMod(chip.modifier)}
                        </span>
                      </button>
                    ))}
                  </div>
                ) : (
                  <span className="text-slate-300">{statblock.savingThrows}</span>
                )}
              </div>
            )}

            {statblock.skills && (
              <div>
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block mb-1">
                  Навыки
                </span>
                {skillChips.length > 0 ? (
                  <div className="flex flex-wrap gap-1">
                    {skillChips.map((chip) => (
                      <button
                        key={chip.label}
                        type="button"
                        onClick={() => performD20Roll(chip.modifier, `Навык: ${chip.label}`)}
                        className="px-2 py-0.5 rounded-md bg-slate-900 hover:bg-slate-800 border border-slate-700 hover:border-amber-500/50 text-slate-200 font-semibold transition"
                        title={`Бросить проверку навыка ${chip.label}`}
                      >
                        {chip.label}{' '}
                        <span className="text-amber-300 font-mono">
                          {formatMod(chip.modifier)}
                        </span>
                      </button>
                    ))}
                  </div>
                ) : (
                  <span className="text-slate-300">{statblock.skills}</span>
                )}
              </div>
            )}

            {statblock.senses && (
              <div className="text-slate-300">
                <strong className="text-slate-200">Чувства:</strong> {statblock.senses}
              </div>
            )}
            {statblock.languages && (
              <div className="text-slate-300">
                <strong className="text-slate-200">Языки:</strong> {statblock.languages}
              </div>
            )}
          </div>
        )}

        {/* Section Quick Tabs */}
        {sections.length > 1 && (
          <div className="flex flex-wrap gap-1">
            <button
              type="button"
              onClick={() => setActiveSectionFilter('all')}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition border ${
                activeSectionFilter === 'all'
                  ? 'bg-amber-500 text-slate-950 border-amber-500'
                  : 'bg-slate-950/70 text-slate-300 border-slate-800 hover:border-slate-700'
              }`}
            >
              Все
            </button>
            {sections.map((section) => (
              <button
                key={section.id}
                type="button"
                onClick={() => setActiveSectionFilter(section.id)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition border ${
                  activeSectionFilter === section.id
                    ? 'bg-rose-500/20 text-rose-300 border-rose-500/50'
                    : 'bg-slate-950/70 text-slate-300 border-slate-800 hover:border-slate-700'
                }`}
              >
                {section.title} ({section.entries.length})
              </button>
            ))}
          </div>
        )}

        {/* Structured Abilities & Actions */}
        {visibleSections.length > 0 ? (
          <div className="space-y-3">
            {visibleSections.map((section) => (
              <div key={section.id} className="space-y-1.5">
                <h4 className="text-[11px] font-bold uppercase tracking-wider text-rose-300 border-b border-slate-800 pb-1 flex items-center gap-1.5">
                  <Swords className="w-3.5 h-3.5" />
                  {section.title}
                </h4>
                <div className="space-y-2">
                  {section.entries.map((entry, idx) => (
                    <div
                      key={`${section.id}-${idx}`}
                      className="p-2.5 rounded-xl bg-slate-950/60 border border-slate-800/80 space-y-1 leading-relaxed"
                    >
                      {entry.name && (
                        <div className="font-bold text-white text-xs">
                          <RollableText
                            text={entry.name}
                            abilityName={entry.name}
                            onRollDice={performDiceRoll}
                            onRollAttack={performD20Roll}
                          />
                        </div>
                      )}
                      <div className="text-slate-300">
                        <RollableText
                          text={entry.description}
                          abilityName={entry.name || section.title}
                          onRollDice={performDiceRoll}
                          onRollAttack={performD20Roll}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        ) : (
          !isLoadingStatblock &&
          !hasPlayerInfo && (
            <div className="p-4 rounded-xl border border-dashed border-slate-800 text-center text-slate-500">
              {isPlayer
                ? 'Для этого персонажа пока нет заметок мастера. Их можно заполнить в разделе «Партия» или через редактирование (карандаш).'
                : 'Для этого участника пока нет описанных действий или способностей. Их можно добавить через редактирование (карандаш).'}
            </div>
          )
        )}
      </div>
    </div>
  );
};

interface ModalProps extends StatblockPanelProps {
  isOpen: boolean;
  onClose: () => void;
}

export const CombatantStatblockModal: React.FC<ModalProps> = ({
  isOpen,
  onClose,
  ...panelProps
}) => {
  const dialogRef = useDialogAccessibility(isOpen, onClose);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-black/80 backdrop-blur-sm animate-in fade-in duration-150">
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label={`Статблок: ${panelProps.combatant.name}`}
        tabIndex={-1}
        className="w-full max-w-xl max-h-[92vh] focus:outline-none"
      >
        <CombatantStatblockPanel {...panelProps} onClose={onClose} />
      </div>
    </div>
  );
};
