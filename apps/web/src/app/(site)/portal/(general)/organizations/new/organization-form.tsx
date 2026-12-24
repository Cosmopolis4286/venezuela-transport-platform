'use client';

import { startTransition, useActionState, useEffect, useRef } from 'react';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Field } from '@/components/ui/label';
import { initialFormState } from '@/lib/form-state';
import { createOrganization } from '../../../actions';
import { RifField } from './rif-field';
import { TypeCards } from './type-cards';

/** What to tell the person when the API refuses a field (its own text is English). */
const FIELD_MESSAGES: Record<string, string> = {
  legalName: 'Escribe la razón social completa (entre 2 y 160 caracteres).',
  tradeName: 'El nombre comercial es muy largo (máximo 120 caracteres).',
  phone: 'Revisa el teléfono: solo números, espacios, + y guiones.',
  email: 'Escribe un correo válido, como nombre@empresa.com.',
  state: 'Escribe el estado (al menos 2 letras).',
  city: 'Escribe la ciudad (al menos 2 letras).',
};

export function OrganizationForm() {
  const [state, action, pending] = useActionState(createOrganization, initialFormState);
  const formRef = useRef<HTMLFormElement>(null);
  const errors = state.fieldErrors ?? {};
  const message = (name: string) =>
    errors[name]
      ? name === 'rif'
        ? errors[name]
        : (FIELD_MESSAGES[name] ?? errors[name])
      : undefined;
  const invalid = (name: string) => (errors[name] ? true : undefined);
  const describe = (name: string) => (errors[name] ? `${name}-error` : undefined);

  // Land on the first field to fix, so a keyboard or screen-reader user does not have to hunt.
  useEffect(() => {
    const form = formRef.current;
    const first = Object.keys(errors)[0];
    if (!form || !first) return;
    const control = form.elements.namedItem(first);
    if (control instanceof HTMLElement && !(control instanceof RadioNodeList)) control.focus();
  }, [errors]);

  return (
    <form
      ref={formRef}
      action={action}
      // React empties a form after its action, even a failed one: submit by hand to keep the text.
      onSubmit={(event) => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        startTransition(() => action(data));
      }}
      className="grid gap-4 sm:grid-cols-2"
    >
      <TypeCards />
      <RifField error={message('rif')} />
      <Field label="Razón social" htmlFor="legalName" error={message('legalName')}>
        <Input
          id="legalName"
          name="legalName"
          minLength={2}
          required
          maxLength={160}
          aria-invalid={invalid('legalName')}
          aria-describedby={describe('legalName')}
        />
      </Field>
      <Field label="Nombre comercial" htmlFor="tradeName" error={message('tradeName')}>
        <Input
          id="tradeName"
          name="tradeName"
          maxLength={120}
          aria-invalid={invalid('tradeName')}
          aria-describedby={describe('tradeName')}
        />
      </Field>
      <Field label="Teléfono" htmlFor="phone" error={message('phone')}>
        <Input
          id="phone"
          name="phone"
          type="tel"
          maxLength={30}
          aria-invalid={invalid('phone')}
          aria-describedby={describe('phone')}
        />
      </Field>
      <Field label="Correo" htmlFor="email" error={message('email')}>
        <Input
          id="email"
          name="email"
          type="email"
          maxLength={254}
          aria-invalid={invalid('email')}
          aria-describedby={describe('email')}
        />
      </Field>
      <Field label="Estado" htmlFor="state" error={message('state')}>
        <Input
          id="state"
          name="state"
          minLength={2}
          maxLength={60}
          aria-invalid={invalid('state')}
          aria-describedby={describe('state')}
        />
      </Field>
      <Field label="Ciudad" htmlFor="city" error={message('city')}>
        <Input
          id="city"
          name="city"
          minLength={2}
          maxLength={80}
          aria-invalid={invalid('city')}
          aria-describedby={describe('city')}
        />
      </Field>
      {state.error && Object.keys(errors).length === 0 ? (
        <Alert variant="destructive" className="sm:col-span-2">
          {state.error}
        </Alert>
      ) : null}
      <div className="sm:col-span-2">
        <Button type="submit" disabled={pending}>
          {pending ? 'Registrando…' : 'Registrar'}
        </Button>
      </div>
    </form>
  );
}
