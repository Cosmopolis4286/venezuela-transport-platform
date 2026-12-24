'use client';

import { ArrowLeft, ArrowRight, Check } from 'lucide-react';
import { startTransition, useActionState, useEffect, useRef, useState } from 'react';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Input, Select } from '@/components/ui/input';
import { Field } from '@/components/ui/label';
import { initialFormState } from '@/lib/form-state';
import { cn } from '@/lib/utils';
import { applyDraft, clearDraft, readDraft, saveDraft } from '@/lib/organization-draft';
import { VENEZUELA_STATES, VENEZUELA_STATE_NAMES } from '@/lib/venezuela';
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

/** The three steps and the fields each one holds (the server names them the same). */
const STEPS = [
  { title: 'Tipo', fields: ['type'] },
  { title: 'Datos legales', fields: ['rif', 'legalName', 'tradeName'] },
  { title: 'Contacto y ubicación', fields: ['phone', 'email', 'state', 'city'] },
] as const;

/** The form, remounted from scratch when the person chooses to start over. */
export function OrganizationForm() {
  const [generation, setGeneration] = useState(0);
  return <Wizard key={generation} onStartOver={() => setGeneration((value) => value + 1)} />;
}

function Wizard({ onStartOver }: { onStartOver: () => void }) {
  const [state, action, pending] = useActionState(createOrganization, initialFormState);
  const formRef = useRef<HTMLFormElement>(null);
  const [step, setStep] = useState(0);
  const [stateName, setStateName] = useState('');
  const [restored, setRestored] = useState(false);
  const last = STEPS.length - 1;
  const errors = state.fieldErrors ?? {};
  const message = (name: string) =>
    errors[name]
      ? name === 'rif'
        ? errors[name]
        : (FIELD_MESSAGES[name] ?? errors[name])
      : undefined;
  const invalid = (name: string) => (errors[name] ? true : undefined);
  const describe = (name: string) => (errors[name] ? `${name}-error` : undefined);

  // A refused field may be on an earlier step: go back to it (adjusting state while rendering, as
  // React advises, rather than in an effect), then focus it once it is visible.
  const [seen, setSeen] = useState(state);
  if (state !== seen) {
    setSeen(state);
    const first = Object.keys(state.fieldErrors ?? {})[0];
    const target = STEPS.findIndex((candidate) =>
      (candidate.fields as readonly string[]).includes(first ?? ''),
    );
    if (target >= 0) setStep(target);
  }
  useEffect(() => {
    // A refused submit: what was typed is still on screen, so keep it as the draft again.
    if (state.error && formRef.current) saveDraft(formRef.current, step);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only when the server answers
  }, [state]);
  useEffect(() => {
    const form = formRef.current;
    const first = Object.keys(state.fieldErrors ?? {})[0];
    if (!form || !first) return;
    const control = form.elements.namedItem(first);
    if (control instanceof HTMLElement && !(control instanceof RadioNodeList)) control.focus();
  }, [state]);

  // Offer back what was typed in an earlier visit (read after mount: it lives in this browser).
  useEffect(() => {
    const form = formRef.current;
    const draft = readDraft();
    if (!form || !draft) return;
    // Async on purpose: the draft is outside React, and its fields fire change events.
    queueMicrotask(() => {
      applyDraft(form, draft);
      setStep(Math.min(Math.max(draft.step, 0), STEPS.length - 1));
      setRestored(true);
    });
  }, []);

  /** Checks only the fields of the visible step, so «Siguiente» says what is missing there. */
  function stepIsValid(): boolean {
    const form = formRef.current;
    if (!form) return false;
    for (const name of STEPS[step]!.fields) {
      const control = form.elements.namedItem(name);
      if (control instanceof HTMLInputElement && !control.reportValidity()) return false;
    }
    return true;
  }
  const go = (to: number) => {
    setStep(to);
    if (formRef.current) saveDraft(formRef.current, to);
    requestAnimationFrame(() =>
      document.getElementById('register-step')?.scrollIntoView({ block: 'nearest' }),
    );
  };

  return (
    <form
      ref={formRef}
      action={action}
      // React empties a form after its action, even a failed one: submit by hand to keep the text.
      onSubmit={(event) => {
        event.preventDefault();
        // Enter on an early step moves on instead of sending half a form.
        if (step < last) {
          if (stepIsValid()) go(step + 1);
          return;
        }
        const data = new FormData(event.currentTarget);
        // The draft goes with the submit (the redirect that follows a success never comes back to
        // erase it); a refusal puts it back below.
        clearDraft();
        startTransition(() => action(data));
      }}
      onChange={(event) => saveDraft(event.currentTarget, step)}
      className="grid gap-4 sm:grid-cols-2"
    >
      {restored ? (
        <Alert className="flex flex-wrap items-center justify-between gap-2 sm:col-span-2">
          <span>Recuperamos lo que habías escrito en este navegador.</span>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              clearDraft();
              onStartOver();
            }}
          >
            Empezar de nuevo
          </Button>
        </Alert>
      ) : null}
      <ol
        id="register-step"
        className="flex items-center gap-2 text-sm sm:col-span-2"
        aria-label="Pasos del registro"
      >
        {STEPS.map((item, index) => (
          <li
            key={item.title}
            aria-current={index === step ? 'step' : undefined}
            className={cn(
              'flex items-center gap-2',
              index === step ? 'font-semibold' : 'text-muted-foreground',
            )}
          >
            <span
              className={cn(
                'flex h-6 w-6 items-center justify-center rounded-full text-xs',
                index < step
                  ? 'bg-primary text-primary-foreground'
                  : index === step
                    ? 'border-2 border-primary text-primary'
                    : 'border',
              )}
            >
              {index < step ? <Check className="h-3.5 w-3.5" aria-hidden /> : index + 1}
            </span>
            <span className={index === step ? '' : 'hidden sm:inline'}>{item.title}</span>
            {index < last ? <span aria-hidden className="h-px w-4 bg-border sm:w-8" /> : null}
          </li>
        ))}
      </ol>
      <div hidden={step !== 0} className="grid gap-4 sm:col-span-2">
        <TypeCards />
      </div>
      <div hidden={step !== 1} className="grid gap-4 sm:col-span-2 sm:grid-cols-2">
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
      </div>
      <div hidden={step !== 2} className="grid gap-4 sm:col-span-2 sm:grid-cols-2">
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
          <Select
            id="state"
            name="state"
            value={stateName}
            onChange={(event) => setStateName(event.target.value)}
            aria-invalid={invalid('state')}
            aria-describedby={describe('state')}
          >
            <option value="">Selecciona un estado</option>
            {VENEZUELA_STATE_NAMES.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </Select>
        </Field>
        <Field
          label="Ciudad"
          htmlFor="city"
          hint="Elige una sugerida o escribe la tuya."
          error={message('city')}
        >
          <Input
            id="city"
            name="city"
            list="city-suggestions"
            autoComplete="off"
            minLength={2}
            maxLength={80}
            aria-invalid={invalid('city')}
            aria-describedby={describe('city')}
          />
          <datalist id="city-suggestions">
            {(VENEZUELA_STATES[stateName] ?? []).map((city) => (
              <option key={city} value={city} />
            ))}
          </datalist>
        </Field>
      </div>
      {state.error && Object.keys(errors).length === 0 ? (
        <Alert variant="destructive" className="sm:col-span-2">
          {state.error}
        </Alert>
      ) : null}
      <div className="flex flex-wrap items-center gap-2 sm:col-span-2">
        {step > 0 ? (
          <Button type="button" variant="outline" onClick={() => go(step - 1)}>
            <ArrowLeft aria-hidden /> Atrás
          </Button>
        ) : null}
        {step < last ? (
          <Button
            // Own key: React must not reuse this button as the submit one on the same click.
            key="next"
            type="button"
            onClick={() => {
              if (stepIsValid()) go(step + 1);
            }}
          >
            Siguiente <ArrowRight aria-hidden />
          </Button>
        ) : (
          <Button key="submit" type="submit" disabled={pending}>
            {pending ? 'Registrando…' : 'Registrar'}
          </Button>
        )}
      </div>
    </form>
  );
}
