import React from 'react';
import { tokenizeAbilityDescription } from '../../utils/statblock';

interface RollableTextProps {
  text: string;
  abilityName?: string;
  onRollDice?: (formula: string, contextLabel?: string) => void;
  onRollAttack?: (modifier: number, contextLabel?: string) => void;
}

/**
 * Renders ability descriptions with clickable dice formulas and attack modifiers,
 * plus visual highlights for save DCs and recharge limits. Text content remains
 * identical to the source string.
 */
export const RollableText: React.FC<RollableTextProps> = ({
  text,
  abilityName,
  onRollDice,
  onRollAttack,
}) => {
  const tokens = tokenizeAbilityDescription(text);

  return (
    <>
      {tokens.map((token, idx) => {
        if (token.type === 'dice' && token.formula && onRollDice) {
          return (
            <button
              key={idx}
              type="button"
              onClick={() => onRollDice(token.formula!, abilityName)}
              title={`Бросить ${token.formula}`}
              className="inline-flex items-center px-1.5 py-px mx-0.5 rounded bg-amber-500/15 hover:bg-amber-500/30 text-amber-300 border border-amber-500/40 font-mono text-[11px] font-bold transition cursor-pointer align-baseline"
            >
              {token.text}
            </button>
          );
        }

        if (token.type === 'attack' && typeof token.modifier === 'number' && onRollAttack) {
          return (
            <button
              key={idx}
              type="button"
              onClick={() => onRollAttack(token.modifier!, abilityName)}
              title={`Бросок атаки: d20 ${token.text}`}
              className="inline-flex items-center px-1.5 py-px mx-0.5 rounded bg-rose-500/15 hover:bg-rose-500/30 text-rose-300 border border-rose-500/40 font-mono text-[11px] font-bold transition cursor-pointer align-baseline"
            >
              {token.text}
            </button>
          );
        }

        if (token.type === 'dc') {
          return (
            <span
              key={idx}
              className="inline-flex items-center px-1.5 py-px mx-0.5 rounded bg-purple-500/15 text-purple-300 border border-purple-500/35 font-semibold text-[11px] align-baseline"
            >
              {token.text}
            </span>
          );
        }

        if (token.type === 'recharge') {
          return (
            <span
              key={idx}
              className="inline-flex items-center px-1.5 py-px mx-0.5 rounded bg-slate-800 text-amber-300 border border-slate-700 text-[10px] font-semibold align-baseline"
            >
              {token.text}
            </span>
          );
        }

        return <React.Fragment key={idx}>{token.text}</React.Fragment>;
      })}
    </>
  );
};
