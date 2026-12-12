import { useCallback, useState } from 'react';
import { ActiveCombatState, PartyMember } from '../types/combat';

type Combat = ActiveCombatState | null;
type Step = {
  before: Combat;
  after: ActiveCombatState;
  hp: Map<string, { before: number; after: number }>;
  label: string;
};

function describeChange(before: Combat, after: ActiveCombatState): string {
  if (after.log[0] && after.log[0] !== before?.log[0]) return after.log[0].message;
  if (!after.log.length && before?.log.length) return 'Журнал очищен';
  const difference = after.combatants.length - (before?.combatants.length ?? 0);
  if (difference > 0) return `Добавлено участников · ${difference}`;
  if (difference < 0) return 'Участник удалён';
  if (before?.currentTurnIndex !== after.currentTurnIndex || before.round !== after.round) {
    return `Ход · ${after.combatants[after.currentTurnIndex]?.name ?? '—'}`;
  }
  return 'Очередь обновлена';
}

// Combat updates are immutable. Share unchanged participants and log entries
// across snapshots, and only reverse HP written by this specific action.
export function useCombatHistory(
  combat: Combat,
  party: PartyMember[],
  restore: (state: Combat, updatedParty: PartyMember[] | null) => void
) {
  const [past, setPast] = useState<Step[]>([]);
  const [future, setFuture] = useState<Step[]>([]);
  const [notice, setNotice] = useState('');
  const clearHistory = useCallback(() => {
    setPast([]);
    setFuture([]);
    setNotice('');
  }, []);

  const record = (after: ActiveCombatState, synced: PartyMember[] | null) => {
    const hp: Step['hp'] = new Map();
    synced?.forEach((member, index) => {
      const before = party[index].currentHp;
      if (before !== member.currentHp) hp.set(member.id, { before, after: member.currentHp });
    });
    const label = describeChange(combat, after);
    setPast([...past, { before: combat, after, hp, label }].slice(-50));
    setFuture([]);
    setNotice(label);
  };

  const move = (direction: 'before' | 'after') => {
    const undo = direction === 'before';
    const source = undo ? past : future;
    const step = source[source.length - 1];
    if (!step) return;
    const restored = step.hp.size ? party.map(member => {
      const hp = step.hp.get(member.id);
      if (!hp || member.currentHp !== hp[undo ? 'after' : 'before']) return member;
      return { ...member, currentHp: Math.min(hp[direction], member.maxHp) };
    }) : null;
    restore(step[direction], restored);
    setPast(undo ? past.slice(0, -1) : [...past, step]);
    setFuture(undo ? [...future, step] : future.slice(0, -1));
    setNotice(`${undo ? 'Отменено' : 'Повторено'} · ${step.label}`);
  };

  return {
    record, clearHistory,
    controls: {
      notice,
      undo: past.length ? () => move('before') : undefined,
      redo: future.length ? () => move('after') : undefined,
    },
  };
}

export type CombatHistoryControls = ReturnType<typeof useCombatHistory>['controls'];
