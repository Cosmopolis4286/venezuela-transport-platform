'use client';

import { checkRif } from '@vtp/shared-types';
import { CircleAlert, CircleCheck } from 'lucide-react';
import { useId, useState } from 'react';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

/** `j123456789` → `J-12345678-9` while typing: letter, 8 digits, check digit. */
function format(raw: string): string {
  const clean = raw.toUpperCase().replace(/[^JGVEPC0-9]/g, '');
  const letter = /^[JGVEPC]/.test(clean) ? clean[0]! : '';
  const digits = clean.slice(letter ? 1 : 0).replace(/\D/g, '');
  const parts = [letter, digits.slice(0, 8), digits.slice(8, 9)].filter(Boolean);
  return parts.join('-');
}

/**
 * The RIF with a mask and a live check: the format is required (the API refuses anything else);
 * a last digit that does not match the formula only warns, because the reviewers check the real
 * certificate and the formula may not cover every case.
 */
export function RifField({ defaultValue = '', error }: { defaultValue?: string; error?: string }) {
  const id = useId();
  const [value, setValue] = useState(format(defaultValue));
  const result = checkRif(value);
  const message =
    error ??
    (result.state === 'ok'
      ? null
      : result.state === 'check_mismatch'
        ? `El último dígito debería ser ${result.expected}. Revisa el RIF; si es correcto, sigue.`
        : null);
  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor={`${id}-rif`}>RIF</Label>
      <div className="relative">
        <Input
          id={`${id}-rif`}
          name="rif"
          required
          maxLength={12}
          inputMode="text"
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          placeholder="J-12345678-9"
          pattern="[JGVEPCjgvepc]-?\d{8}-?\d"
          title="Una letra (J, G, V, E, P o C), 8 números y un dígito: J-12345678-9"
          value={value}
          onChange={(event) => setValue(format(event.target.value))}
          aria-invalid={error ? true : undefined}
          aria-describedby={`${id}-rif-hint`}
          className="pr-9"
        />
        <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center">
          {result.state === 'ok' ? (
            <CircleCheck className="h-4 w-4 text-success" aria-hidden />
          ) : result.state === 'check_mismatch' ? (
            <CircleAlert className="h-4 w-4 text-warning" aria-hidden />
          ) : null}
        </span>
      </div>
      <p
        id={`${id}-rif-hint`}
        role={message ? (error ? 'alert' : 'status') : undefined}
        className={
          error
            ? 'text-xs text-destructive'
            : message
              ? 'text-xs text-warning'
              : 'text-xs text-muted-foreground'
        }
      >
        {message ?? 'Una letra, 8 números y un dígito. Ejemplo: J-12345678-9'}
      </p>
    </div>
  );
}
