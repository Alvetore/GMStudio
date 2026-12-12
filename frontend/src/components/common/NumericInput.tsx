import React, { useEffect, useState } from 'react';

interface NumericInputProps
  extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'type' | 'value' | 'onChange'> {
  value: number;
  onChange: (nextValue: number) => void;
  min?: number;
  max?: number;
  fallback?: number;
  /** Group typing, arrows and final normalization into one edit. */
  commitOnBlur?: boolean;
}

function clampValue(num: number, min?: number, max?: number): number {
  let result = num;
  if (typeof min === 'number') result = Math.max(min, result);
  if (typeof max === 'number') result = Math.min(max, result);
  return result;
}

/**
 * Controlled integer input that allows clearing or typing a leading '-' without
 * snapping back to 0/1 mid-keystroke, normalizing on blur.
 */
export const NumericInput: React.FC<NumericInputProps> = ({
  value,
  onChange,
  min,
  max,
  fallback,
  commitOnBlur = false,
  onBlur,
  onKeyDown,
  ...rest
}) => {
  const [draft, setDraft] = useState<string>(String(value));
  const [isFocused, setIsFocused] = useState(false);

  useEffect(() => {
    if (!isFocused) {
      setDraft(String(value));
    }
  }, [value, isFocused]);

  const commitDraft = () => {
    const trimmed = draft.trim();
    const parsed = parseInt(trimmed, 10);
    const defaultVal = fallback ?? (typeof min === 'number' ? min : 0);
    const committed = Number.isFinite(parsed)
      ? clampValue(parsed, min, max)
      : clampValue(defaultVal, min, max);
    setDraft(String(committed));
    if (committed !== value) {
      onChange(committed);
    }
  };

  const allowNegative = typeof min !== 'number' || min < 0;

  return (
    <input
      {...rest}
      type="text"
      inputMode="numeric"
      value={draft}
      onFocus={(e) => {
        setIsFocused(true);
        rest.onFocus?.(e);
      }}
      onChange={(e) => {
        const nextRaw = e.target.value;
        const draftPattern = allowNegative ? /^-?\d*$/ : /^\d*$/;
        if (!draftPattern.test(nextRaw)) return;

        setDraft(nextRaw);
        const trimmed = nextRaw.trim();
        if (!commitOnBlur && /^-?\d+$/.test(trimmed)) {
          const parsed = parseInt(trimmed, 10);
          if (Number.isFinite(parsed)) {
            onChange(clampValue(parsed, min, max));
          }
        }
      }}
      onBlur={(e) => {
        setIsFocused(false);
        commitDraft();
        onBlur?.(e);
      }}
      onKeyDown={(e) => {
        if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
          e.preventDefault();
          const current = parseInt(draft.trim(), 10);
          const base = Number.isFinite(current) ? current : value;
          const next = clampValue(base + (e.key === 'ArrowUp' ? 1 : -1), min, max);
          setDraft(String(next));
          if (!commitOnBlur) onChange(next);
        } else if (e.key === 'Enter') {
          if (commitOnBlur) e.currentTarget.blur();
          else commitDraft();
        }
        onKeyDown?.(e);
      }}
    />
  );
};
