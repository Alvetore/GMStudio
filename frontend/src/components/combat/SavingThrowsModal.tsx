import { useState } from 'react';
import { Dices, X } from 'lucide-react';
import type { Combatant } from '../../types/combat';
import { adjustHp, type SaveResult } from '../../utils/combatHp';
import { rollD20WithModifier } from '../../utils/dice';
import { ABILITY_META, parseModifierChips } from '../../utils/statblock';
import { useDialogAccessibility } from '../../utils/useDialogAccessibility';

interface Props {
  targets: Combatant[];
  damage: number;
  onClose: () => void;
  onApply: (saves: ReadonlyMap<string, SaveResult>) => void;
}

type Ability = typeof ABILITY_META[number];

function modifier(c: Combatant, ability: Ability) {
  const block = c.statblock;
  const bonus = parseModifierChips(block?.savingThrows).find(chip =>
    chip.label.toUpperCase().startsWith(ability.label) || chip.label.toLowerCase() === ability.key
  );
  if (bonus) return String(bonus.modifier);
  const score = block?.stats?.[ability.key];
  return typeof score === 'number' && Number.isFinite(score) ? String(Math.floor((score - 10) / 2)) : '';
}

export function SavingThrowsModal({ targets, damage, onClose, onApply }: Props) {
  const ref = useDialogAccessibility(true, onClose);
  const [ability, setAbility] = useState<Ability>(ABILITY_META[1]);
  const [dc, setDc] = useState('15');
  const [bonuses, setBonuses] = useState(new Map<string, string>());
  const [results, setResults] = useState(new Map<string, SaveResult>());
  const bonus = (c: Combatant) => bonuses.get(c.id) ?? modifier(c, ability);
  const canRoll = Number.isSafeInteger(Number(dc)) && Number(dc) > 0 &&
    targets.every(c => bonus(c) !== '' && Number.isSafeInteger(Number(bonus(c))));
  const roll = () => {
    const next = new Map<string, SaveResult>();
    for (const c of targets) {
      const result = rollD20WithModifier(Number(bonus(c)));
      next.set(c.id, { half: result.total >= Number(dc), roll: `${ability.label} СЛ ${dc} · ${result.text}` });
    }
    setResults(next);
  };
  const field = 'rounded-lg bg-slate-950 border border-slate-700 h-11 px-2 w-16';
  const effective = (c: Combatant) => results.get(c.id)?.half ? Math.floor(damage / 2) : damage;
  const canApply = targets.some(c => effective(c) && c.hp.current + c.hp.temp > 0);

  return (
    <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-2">
      <div role="dialog" aria-modal="true" aria-label="Спасброски" ref={ref}
        className="w-full max-w-lg max-h-[95dvh] flex flex-col rounded-2xl bg-slate-900 p-3 text-sm gap-2">
        <div className="flex items-center justify-between">
          <h3 className="text-base font-bold">Спасброски · {damage} урона</h3>
          <button onClick={onClose} className="game-btn" aria-label="Закрыть"><X size={16} /></button>
        </div>
        <div className="overflow-y-auto space-y-2">
          <p className="text-xs text-slate-400">Отметьте половину урона вручную или проверьте бонусы и бросьте d20 за всех. Пустое поле означает, что бонус неизвестен.</p>
          <div className="flex flex-wrap items-center gap-2">
            <select className={field + ' w-20'} aria-label="Характеристика" value={ability.key} onChange={e => {
              setAbility(ABILITY_META.find(a => a.key === e.target.value)!);
              setBonuses(new Map());
              setResults(new Map());
            }}>
              {ABILITY_META.map(a => <option key={a.key} value={a.key}>{a.label}</option>)}
            </select>
            <label>СЛ <input type="number" min={1} className={field} value={dc}
              onChange={e => { setDc(e.target.value); setResults(new Map()); }} /></label>
            <button className="game-btn" disabled={!canRoll} onClick={roll}><Dices size={16}/> d20 за всех</button>
          </div>
          {targets.map(c => {
            const result = results.get(c.id);
            const hp = adjustHp(c.hp, -effective(c));
            return (
              <div key={c.id} className="flex flex-wrap gap-2 items-center border-t border-slate-800 pt-2">
                <div className="flex-1 min-w-24 break-words">
                  <div className="font-semibold">{c.name}</div>
                  <div className="text-xs text-slate-400">{c.hp.current}{c.hp.temp > 0 && ' +' + c.hp.temp} → {hp.current}{hp.temp > 0 && ' +' + hp.temp} HP</div>
                  {result?.roll && <div className="text-xs text-amber-300">{result.roll}</div>}
                </div>
                <input type="number" className={field} aria-label={`Бонус · ${c.name}`} placeholder="±" value={bonus(c)}
                  onChange={e => {
                    setBonuses(new Map(bonuses).set(c.id, e.target.value));
                    const next = new Map(results);
                    next.delete(c.id);
                    setResults(next);
                  }} />
                <label className="flex h-11 items-center gap-1">
                  <input type="checkbox" className="h-5 w-5" aria-label={`Половина урона · ${c.name}`}
                    checked={!!result?.half} onChange={e =>
                      setResults(new Map(results).set(c.id, { half: e.target.checked }))
                    } /> ½
                </label>
              </div>
            );
          })}
        </div>
        <button className="game-btn game-hit" disabled={!canApply} onClick={() => onApply(results)}>Применить урон</button>
      </div>
    </div>
  );
}
