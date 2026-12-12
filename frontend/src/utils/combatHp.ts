import type { ActiveCombatState, Combatant } from '../types/combat';
import { makeLogId } from './turnEngine';

export function adjustHp(hp: Combatant['hp'], delta: number): Combatant['hp'] {
  if (delta >= 0) return { ...hp, current: Math.min(hp.max, hp.current + delta) };
  const absorbed = Math.min(hp.temp, -delta);
  return { ...hp, temp: hp.temp - absorbed, current: Math.max(0, hp.current + delta + absorbed) };
}

export interface SaveResult {
  half: boolean;
  roll?: string;
}

export function applyGroupHp(
  state: ActiveCombatState, ids: ReadonlySet<string>, delta: number,
  saves?: ReadonlyMap<string, SaveResult>
): ActiveCombatState {
  if (!Number.isSafeInteger(delta) || !delta || Math.abs(delta) > 999) return state;
  const details: string[] = [];
  let total = 0;
  const combatants = state.combatants.map(c => {
    if (!ids.has(c.id)) return c;
    const save = delta < 0 ? saves?.get(c.id) : undefined;
    const hp = adjustHp(c.hp, save?.half ? Math.ceil(delta / 2) : delta);
    const changed = Math.abs(hp.current + hp.temp - c.hp.current - c.hp.temp);
    total += changed;
    const roll = save?.roll ? ` (${save.roll})` : '';
    details.push(`${c.name}${roll}${save?.half ? ' ½' : ''} → ${hp.current}/${hp.max}${hp.temp ? ' +' + hp.temp : ''}`);
    return changed ? { ...c, hp, isDefeated: hp.current <= 0 } : c;
  });
  if (!total) return state;
  const message = `${delta < 0 ? 'Урон' : 'Лечение'} · ${total} HP суммарно · ${details.join(', ')}`;
  return {
    ...state, combatants,
    log: [{
      id: makeLogId('hp'),
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      round: state.round, message, type: delta < 0 ? 'damage' : 'heal',
    }, ...state.log],
  };
}
