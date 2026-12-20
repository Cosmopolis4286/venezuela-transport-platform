'use client';

import Link from 'next/link';
import { useState } from 'react';
import { PasswordInput } from '@/components/auth/password-input';
import { StrengthMeter } from '@/components/auth/strength-meter';
import { saveAccount } from '@/app/[lang]/(inner)/reserva/[id]/actions';
import { ActionForm, SubmitButton } from '@/components/portal/action-form';
import { Input } from '@/components/ui/input';
import { Field } from '@/components/ui/label';
import { cleanName } from '@/lib/checkout';
import type { Messages } from '@/i18n/messages';

/** Offered to a guest on the booking page: turns this browser's bookings into an account. */
export function SaveAccount({
  bookingId,
  lang,
  firstName,
  lastName,
  t,
}: {
  bookingId: string;
  lang: string;
  firstName: string;
  lastName: string;
  t: Messages['checkout'];
}) {
  const [password, setPassword] = useState('');
  const [names, setNames] = useState({ firstName, lastName });
  return (
    <section className="flex flex-col gap-3 rounded-lg border bg-muted/30 p-4">
      <h2 className="text-lg font-semibold">{t.accountTitle}</h2>
      <p className="text-sm text-muted-foreground">{t.accountIntro}</p>
      <ActionForm action={saveAccount} hidden={{ lang, bookingId }}>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={t.firstName} htmlFor="acc-first">
            <Input
              id="acc-first"
              name="firstName"
              required
              autoComplete="given-name"
              value={names.firstName}
              onChange={(e) => setNames((n) => ({ ...n, firstName: cleanName(e.target.value) }))}
            />
          </Field>
          <Field label={t.lastName} htmlFor="acc-last">
            <Input
              id="acc-last"
              name="lastName"
              required
              autoComplete="family-name"
              value={names.lastName}
              onChange={(e) => setNames((n) => ({ ...n, lastName: cleanName(e.target.value) }))}
            />
          </Field>
        </div>
        <Field label={t.accountEmail} htmlFor="acc-email">
          <Input
            id="acc-email"
            name="email"
            type="email"
            required
            autoComplete="email"
            autoCapitalize="none"
            spellCheck={false}
            maxLength={254}
          />
        </Field>
        <Field label={t.accountPassword} htmlFor="acc-password">
          <PasswordInput
            id="acc-password"
            name="password"
            required
            minLength={10}
            maxLength={128}
            autoComplete="new-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
          <StrengthMeter password={password} />
        </Field>
        <SubmitButton className="w-fit">{t.accountCreate}</SubmitButton>
      </ActionForm>
      <Link
        href={`/login?next=${encodeURIComponent(`/${lang}/reserva/${bookingId}`)}`}
        className="w-fit text-sm underline underline-offset-4"
      >
        {t.accountHaveOne}
      </Link>
    </section>
  );
}
