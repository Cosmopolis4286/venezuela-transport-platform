'use client';

import Link from 'next/link';
import { useActionState, useState, type ChangeEvent } from 'react';
import { PasswordInput } from '@/components/auth/password-input';
import { StrengthMeter } from '@/components/auth/strength-meter';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardDescription, CardTitle, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Field } from '@/components/ui/label';
import { initialFormState } from '@/lib/form-state';
import { register } from '../actions';

export function RegisterForm() {
  const [state, action, pending] = useActionState(register, initialFormState);
  // Controlled, so what was typed survives the form reset after an error.
  const [values, setValues] = useState({ firstName: '', lastName: '', email: '', password: '' });
  const bind = (name: keyof typeof values) => ({
    name,
    value: values[name],
    onChange: (event: ChangeEvent<HTMLInputElement>) =>
      setValues((current) => ({ ...current, [name]: event.target.value })),
  });
  return (
    <Card>
      <CardContent className="flex flex-col gap-4 p-6">
        <div className="flex flex-col gap-1">
          <CardTitle>Crear cuenta</CardTitle>
          <CardDescription>Para pasajeros, empresas y operadores.</CardDescription>
        </div>
        <form action={action} className="flex flex-col gap-4">
          <div className="grid grid-cols-2 gap-3">
            <Field label="Nombre" htmlFor="firstName">
              <Input
                id="firstName"
                {...bind('firstName')}
                autoComplete="given-name"
                maxLength={80}
                required
                autoFocus
              />
            </Field>
            <Field label="Apellido" htmlFor="lastName">
              <Input id="lastName" {...bind('lastName')} autoComplete="family-name" required />
            </Field>
          </div>
          <Field label="Correo" htmlFor="email">
            <Input
              id="email"
              {...bind('email')}
              type="email"
              autoComplete="email"
              autoCapitalize="none"
              spellCheck={false}
              maxLength={254}
              required
            />
          </Field>
          <Field label="Contraseña" htmlFor="password">
            <PasswordInput
              id="password"
              {...bind('password')}
              autoComplete="new-password"
              minLength={10}
              maxLength={128}
              required
            />
            <StrengthMeter password={values.password} />
          </Field>
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" name="acceptTerms" required className="mt-1" />
            <span>
              Acepto los{' '}
              <Link
                href="/es/legal/terminos"
                target="_blank"
                className="underline underline-offset-4"
              >
                Términos y Condiciones
              </Link>{' '}
              y la{' '}
              <Link
                href="/es/legal/privacidad"
                target="_blank"
                className="underline underline-offset-4"
              >
                Política de Privacidad
              </Link>
              .
            </span>
          </label>
          {state.error ? (
            <Alert variant="destructive">
              {state.fieldErrors?.acceptTerms
                ? 'Debes aceptar los Términos y la Política de Privacidad para crear la cuenta.'
                : (state.fieldErrors?.password ?? state.error)}
            </Alert>
          ) : null}
          <Button type="submit" disabled={pending}>
            {pending ? 'Creando…' : 'Crear cuenta'}
          </Button>
        </form>
        <p className="text-center text-sm text-muted-foreground">
          ¿Ya tienes cuenta?{' '}
          <Link
            href="/login"
            className="font-medium text-foreground underline-offset-4 hover:underline"
          >
            Inicia sesión
          </Link>
        </p>
      </CardContent>
    </Card>
  );
}
