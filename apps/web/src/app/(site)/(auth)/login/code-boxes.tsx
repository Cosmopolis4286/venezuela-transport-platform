'use client';

import { useState } from 'react';
import { onlyDigits } from '@/lib/login-hints';
import { cn } from '@/lib/utils';

/**
 * Six boxes drawn over ONE real input: typing, pasting, backspace and the SMS autofill
 * (`one-time-code`) all work as in any text field, and a screen reader meets a single field.
 */
export function CodeBoxes({
  id,
  name,
  label,
  length = 6,
  disabled,
  invalid,
  onChange,
  onComplete,
}: {
  id: string;
  name: string;
  label: string;
  length?: number;
  disabled?: boolean;
  invalid?: boolean;
  onChange?: (complete: boolean) => void;
  onComplete?: () => void;
}) {
  const [code, setCode] = useState('');
  const [focused, setFocused] = useState(false);
  const active = Math.min(code.length, length - 1);
  return (
    <div className="relative">
      <div className="flex justify-between gap-2" aria-hidden>
        {Array.from({ length }, (_, index) => (
          <div
            key={index}
            className={cn(
              'flex h-12 w-full items-center justify-center rounded-md border bg-background font-mono text-xl transition-[border-color,box-shadow] duration-150',
              invalid ? 'border-destructive' : 'border-input',
              focused && index === active && 'border-ring ring-2 ring-ring/40',
              code[index] && 'motion-safe:animate-pop',
            )}
          >
            {code[index] ?? ''}
          </div>
        ))}
      </div>
      <input
        id={id}
        name={name}
        aria-label={label}
        aria-invalid={invalid || undefined}
        inputMode="numeric"
        autoComplete="one-time-code"
        pattern={`\\d{${length}}`}
        maxLength={length}
        required
        autoFocus
        disabled={disabled}
        value={code}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        onChange={(event) => {
          const digits = onlyDigits(event.target.value, length);
          setCode(digits);
          onChange?.(digits.length === length);
          if (digits.length === length && !disabled) setTimeout(() => onComplete?.(), 0);
        }}
        // Transparent, but still the element that is focused, typed into and pasted over.
        className="absolute inset-0 h-full w-full cursor-text bg-transparent text-transparent caret-transparent outline-none"
      />
    </div>
  );
}
