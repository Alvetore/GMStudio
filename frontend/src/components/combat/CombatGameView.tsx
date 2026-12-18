import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ArrowRight, Check, Dices, Ellipsis, Minus, Plus, Redo2, Scroll, Undo2, X } from 'lucide-react';
import type { ActiveCombatState, Combatant } from '../../types/combat';
import { findNextTurn } from '../../utils/combatUtils';
import { applyGroupHp, type SaveResult } from '../../utils/combatHp';
import type { CombatHistoryControls } from '../../utils/useCombatHistory';
import { SavingThrowsModal } from './SavingThrowsModal';
import './CombatGameView.css';

interface Props {
  state: ActiveCombatState;
  history?: CombatHistoryControls;
  soundtrack?: ReactNode;
  journal?: ReactNode;
  onUpdate: (state: ActiveCombatState) => void;
  onExit: () => void;
  onNext: () => void;
  onDice?: () => void;
  onToggleLog: () => void;
  onHp: (c: Combatant) => void;
  onCondition: (c: Combatant) => void;
  onRemoveCondition: (id: string, conditionId: string) => void;
  onStatblock: (c: Combatant) => void;
  onEdit: (c: Combatant) => void;
  onDelay: (id: string) => void;
  onGroup?: (c: Combatant) => void;
  onAdd: () => void;
  onRemove: (id: string) => void;
}

export function HistoryButtons({ history }: { history: CombatHistoryControls }) {
  return (
    <div className="flex items-center shrink-0 gap-1">
      <button className="game-btn" disabled={!history.undo} onClick={history.undo}
        aria-label="Отменить действие" title="Отменить действие (Ctrl+Z)">
        <Undo2 size={17} /> <span className="hidden sm:inline">Отменить</span>
      </button>
      <button className="game-btn" disabled={!history.redo} onClick={history.redo}
        aria-label="Повторить действие" title="Повторить действие (Ctrl+Y)">
        <Redo2 size={17} /> <span className="hidden sm:inline">Повторить</span>
      </button>
    </div>
  );
}

function describe(c: Combatant) {
  const conditions = c.conditions.map(status =>
    status.name + (status.roundsRemaining === null ? '' : ' ' + status.roundsRemaining)
  );
  return [`КД ${c.armorClass}`, c.isDefeated && 'Повержен', c.isDelayed && 'Задержка', ...conditions]
    .filter(Boolean).join(' · ');
}

export function CombatGameView(props: Props) {
  const { state, history, soundtrack, journal } = props;
  const { combatants, currentTurnIndex, round } = state;
  const current = combatants[currentTurnIndex];
  const next = findNextTurn(combatants, currentTurnIndex);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [amount, setAmount] = useState('6');
  const [expanded, setExpanded] = useState<string | null>(null);
  const [showSaves, setShowSaves] = useState(false);
  const currentRow = useRef<HTMLDivElement>(null);
  const queue = useRef<HTMLDivElement>(null);
  const actions = useRef<HTMLDivElement>(null);
  const targets = combatants.filter(c => selected.has(c.id));
  const value = Number(amount);
  const valid = Number.isInteger(value) && value > 0 && value <= 999;
  const canDamage = valid && targets.some(c => c.hp.current > 0 || c.hp.temp > 0);
  const canHeal = valid && targets.some(c => c.hp.current < c.hp.max);

  useEffect(() => {
    setSelected(new Set());
    setExpanded(null);
    setShowSaves(false);
    currentRow.current?.scrollIntoView?.({ block: 'nearest' });
  }, [current?.id, round]);

  useEffect(() => {
    if (targets.length !== selected.size) {
      setSelected(new Set(targets.map(c => c.id)));
      setShowSaves(false);
    }
    if (expanded && !combatants.some(c => c.id === expanded)) setExpanded(null);
  }, [combatants, expanded, targets.length, selected.size]);

  useEffect(() => {
    actions.current?.scrollIntoView?.({ block: 'nearest' });
  }, [expanded]);

  const logOpen = !!journal;
  useEffect(() => {
    if (logOpen && queue.current) queue.current.scrollTop = 0;
  }, [logOpen]);

  const toggle = (id: string) => {
    setSelected(previous => {
      const ids = new Set(previous);
      if (ids.has(id)) ids.delete(id);
      else ids.add(id);
      return ids;
    });
  };
  const apply = (delta: number, saves?: ReadonlyMap<string, SaveResult>) => {
    const updated = applyGroupHp(state, selected, delta, saves);
    if (updated !== state) props.onUpdate(updated);
    setShowSaves(false);
  };

  return (
    <section className="game-board bg-slate-950 text-slate-100" aria-label="Режим игры">
      <div className="game-top">
        <div className="flex items-center gap-1">
          <div className="flex-1 min-w-0">
            <div className="font-bold uppercase tracking-widest text-[11px] text-amber-400">Раунд {round}</div>
            <h2 className="font-rpg text-lg font-bold truncate" title={state.encounterTitle}>{state.encounterTitle || 'Бой'}</h2>
          </div>
          <button className="game-btn" onClick={props.onDice} title="Кубики" aria-label="Кубики"><Dices size={18}/></button>
          <button className="game-btn" onClick={props.onToggleLog} aria-pressed={!!journal}
            title="Журнал боя" aria-label="Журнал боя"><Scroll size={18}/></button>
          <button className="game-btn" onClick={props.onExit} aria-label="Полный вид" title="Полный вид">
            <X size={18}/><span className="hidden sm:inline">Полный вид</span>
          </button>
        </div>
        <div className="flex items-center gap-2 mt-2">
          <div className="flex-1 min-w-0" aria-live="polite">
            <div className="truncate text-amber-300 font-bold">{next ? current?.name : 'Нет активных'}</div>
            <div className="truncate text-xs text-slate-400">{next
              ? (next.roundIncrement ? 'Новый раунд · ' : 'Затем · ') + combatants[next.index].name
              : 'Можно исцелить'}</div>
          </div>
          <button className="game-btn game-next" disabled={!next} onClick={props.onNext}>
            След. ход <ArrowRight size={17}/>
          </button>
        </div>
      </div>

      <div ref={queue} className="game-queue bg-slate-900 border-y border-slate-800" role="group" aria-label="Очередь и выбор целей">
        {journal}
        {combatants.map((c, i) => {
          const active = i === currentTurnIndex;
          const checked = selected.has(c.id);
          const open = expanded === c.id;
          const info = describe(c);
          const { current: hp, max, temp } = c.hp;
          return (
            <div key={c.id} ref={active ? currentRow : undefined} className="border-b border-slate-800">
              <div className={`game-row flex items-center ${active ? 'bg-amber-500/10' : ''}`} aria-current={active ? 'step' : undefined}>
                <button className="game-unit flex-1 min-w-0" aria-pressed={checked} onClick={() => toggle(c.id)}
                  aria-label={`${c.name}, ${active ? 'текущий ход, ' : ''}инициатива ${c.initiative}, ${hp} из ${max} HP${temp ? ', временные HP ' + temp : ''}, ${info}`}>
                  <span className={`grid place-items-center min-h-8 rounded-lg text-xs font-bold ${active ? 'bg-amber-400 text-slate-950' : 'bg-slate-800'}`}>
                    {c.initiative}
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate font-semibold" title={c.name}>{c.name}</span>
                    <span className="block truncate text-xs text-slate-400 mt-0.5" title={info}>{info}</span>
                  </span>
                  <span className="text-right font-semibold text-xs sm:text-sm">
                    {hp} / {max}{temp > 0 && <span className="game-temp"> +{temp}</span>}
                    <span className="block mt-1.5 h-1.5 rounded-full bg-slate-800 overflow-hidden">
                      <span className={`block h-full rounded-full ${hp * 3 < max ? 'bg-rose-400' : 'bg-emerald-400'}`}
                        style={{ width: `${100 * hp / max}%` }} />
                    </span>
                  </span>
                  <span className={`grid place-items-center h-5 rounded-md border ${checked ? 'bg-amber-400 border-amber-400 text-slate-950' : 'border-slate-500'}`}>
                    {checked && <Check size={16} strokeWidth={3} />}
                  </span>
                </button>
                <button className="w-11 h-12 shrink-0 grid place-items-center text-slate-400 hover:text-amber-300"
                  aria-expanded={open} aria-label={`Действия · ${c.name}`} onClick={() => setExpanded(open ? null : c.id)}>
                  <Ellipsis size={20} />
                </button>
              </div>
              {open && <div ref={actions} className="flex flex-wrap gap-1.5 p-2 bg-slate-950">
                <div className="w-full break-words text-sm font-bold">{c.name} · КД {c.armorClass}</div>
                {c.conditions.map(status => (
                  <button key={status.id} className="game-btn text-amber-300" onClick={() => props.onRemoveCondition(c.id, status.id)}
                    aria-label={`Снять статус ${status.name}`}>{status.name} {status.roundsRemaining} <X size={14}/></button>
                ))}
                <button className="game-btn" onClick={() => props.onHp(c)}>HP</button>
                <button className="game-btn" onClick={() => props.onCondition(c)}>+ Статус</button>
                <button className="game-btn" onClick={() => props.onStatblock(c)}>Статблок</button>
                <button className="game-btn" onClick={() => props.onDelay(c.id)}>{c.isDelayed ? 'Вернуть' : 'Задержать'}</button>
                {props.onGroup && (
                  <button className="game-btn" onClick={() => props.onGroup!(c)} aria-label={`Группа: ${c.name}`}>Группа</button>
                )}
                <button className="game-btn" onClick={() => props.onEdit(c)}>Изменить</button>
                <button className="game-btn game-hit" onClick={() => props.onRemove(c.id)}>Удалить</button>
              </div>}
            </div>
          );
        })}
        <button className="game-btn w-full" onClick={props.onAdd}><Plus size={16}/> Участник</button>
      </div>

      <div className="game-bottom">
        <div className="game-tray">
          <div className="flex items-center justify-between text-xs text-slate-400">
            {targets.length ? <button className="min-h-10 inline-flex items-center gap-1" onClick={() => setSelected(new Set())}
              aria-label="Снять выбор целей">Выбрано целей · {targets.length} <X size={14} /></button>
              : <span className="py-2">Выберите цели в списке</span>}
            <button className="text-amber-300 min-h-10 disabled:text-slate-500" disabled={!canDamage}
              onClick={() => setShowSaves(true)}>Спасброски</button>
          </div>
          <div className="grid grid-cols-[4rem_1fr_1fr] gap-1.5">
            <input aria-label="Количество HP" type="number" step={1} min={1} max={999} inputMode="numeric"
              className="w-full text-center rounded-xl bg-slate-900 border border-slate-700"
              value={amount} onFocus={e => e.target.select()} onChange={e => setAmount(e.target.value)} />
            <button className="game-btn game-hit" disabled={!canDamage} onClick={() => apply(-value)}><Minus size={16}/>Урон</button>
            <button className="game-btn game-heal" disabled={!canHeal} onClick={() => apply(value)}><Plus size={16}/>Лечение</button>
          </div>
          <div className="flex gap-2 items-center justify-between py-1.5">
            <span className="line-clamp-2 text-xs text-slate-400 break-words" aria-live="polite" title={history?.notice}>
              {history?.notice || state.log[0]?.message || 'Ход · ' + (current?.name ?? '—')}
            </span>
            {history && <HistoryButtons history={history} />}
          </div>
        </div>
        {soundtrack}
      </div>
      {showSaves && targets.length > 0 && <SavingThrowsModal targets={targets} damage={value}
        onClose={() => setShowSaves(false)} onApply={saves => apply(-value, saves)} />}
    </section>
  );
}
