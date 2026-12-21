'use client';

import { PASSWORD_MIN_LENGTH } from '@vtp/shared-types';
import { useActionState, useEffect, useRef, useState } from 'react';
import { changePassword } from '@/app/(site)/portal/(general)/account/actions';
import { PasswordInput } from '@/components/auth/password-input';
import { StrengthMeter } from '@/components/auth/strength-meter';
import { SubmitButton } from '@/components/portal/action-form';
import { Alert } from '@/components/ui/alert';
import { Label } from '@/components/ui/label';
import { toast } from '@/components/ui/use-toast';
import { initialFormState } from '@/lib/form-state';

/** Change (or first-time set) password with the live strength hint; clears itself on success. */
export function PasswordForm({ hasPassword }: { hasPassword: boolean }) {
  const [state, action] = useActionState(changePassword, initialFormState);
  const [next, setNext] = useState('');
  const [again, setAgain] = useState('');
  const formRef = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (!state.success) return;
    toast({ variant: 'success', description: state.success });
    formRef.current?.reset();
    // Clearing the controlled fields after a successful save is the point of this effect.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setNext('');
    setAgain('');
  }, [state]);
  const mismatch = again.length > 0 && next !== again;
  return (
    <form ref={formRef} action={action} className="flex max-w-md flex-col gap-4">
      {hasPassword ? (
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="currentPassword">Contraseña actual</Label>
          <PasswordInput
            id="currentPassword"
            name="currentPassword"
            required
            autoComplete="current-password"
          />
        </div>
      ) : null}
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="newPassword">
          {hasPassword ? 'Contraseña nueva' : 'Crea una contraseña'}
        </Label>
        <PasswordInput
          id="newPassword"
          name="newPassword"
          required
          minLength={PASSWORD_MIN_LENGTH}
          autoComplete="new-password"
          value={next}
          onChange={(event) => setNext(event.target.value)}
        />
        <StrengthMeter password={next} />
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="confirmPassword">Repite la contraseña nueva</Label>
        <PasswordInput
          id="confirmPassword"
          name="confirmPassword"
          required
          autoComplete="new-password"
          value={again}
          onChange={(event) => setAgain(event.target.value)}
        />
        {mismatch ? <p className="text-xs text-destructive">No coinciden.</p> : null}
      </div>
      {state.error ? <Alert variant="destructive">{state.error}</Alert> : null}
      <div>
        <SubmitButton disabled={mismatch || next.length < PASSWORD_MIN_LENGTH}>
          {hasPassword ? 'Cambiar contraseña' : 'Guardar contraseña'}
        </SubmitButton>
      </div>
    </form>
  );
}
