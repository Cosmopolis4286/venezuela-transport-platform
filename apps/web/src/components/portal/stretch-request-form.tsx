'use client';

import {
  formatMoney,
  MAX_TAXI_PASSENGERS,
  networkClock,
  type StretchOption,
} from '@vtp/shared-types';
import { useState } from 'react';
import { ActionForm, SubmitButton } from '@/components/portal/action-form';
import { Input, Select, Textarea } from '@/components/ui/input';
import { Field } from '@/components/ui/label';
import type { FormState } from '@/lib/form-state';
import type { Messages } from '@/i18n/messages';
import { cn } from '@/lib/utils';

export type StretchAction = (state: FormState, form: FormData) => Promise<FormState>;

/**
 * «Moto o taxi por tramo»: the vehicle (with the fares of the lines that ride the stretch), now or
 * later, a phone for the driver and, if wanted, where to be picked up near the origin stop.
 */
export function StretchRequestForm({
  fromStopId,
  toStopId,
  options,
  days,
  phone,
  phoneRequired,
  t,
  action,
  guest,
}: {
  fromStopId: string;
  toStopId: string;
  options: StretchOption[];
  /** The next days to choose from, `value` as `YYYY-MM-DD`. */
  days: { value: string; label: string }[];
  phone?: string;
  /** The account has no verified phone: the driver can only call the one typed here. */
  phoneRequired: boolean;
  t: Messages['taxiStretch'];
  action: StretchAction;
  /** No account: asks to accept the Terms and carries the language to the action. */
  guest?: { lang: string };
}) {
  const [mode, setMode] = useState(options[0]!.mode);
  const [when, setWhen] = useState<'now' | 'later'>('now');
  return (
    <ActionForm
      action={action}
      hidden={{ fromStopId, toStopId, ...(guest ? { lang: guest.lang } : {}) }}
      className="flex flex-col gap-4"
    >
      <fieldset className="flex flex-col gap-2">
        <legend className="text-sm font-medium">{t.vehicle}</legend>
        <div className="grid gap-2 sm:grid-cols-2">
          {options.map((option) => (
            <label
              key={option.mode}
              className={cn(
                'flex cursor-pointer flex-col gap-0.5 rounded-lg border px-4 py-3 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring',
                mode === option.mode ? 'border-primary bg-primary/5' : 'hover:bg-accent',
              )}
            >
              <input
                type="radio"
                name="mode"
                value={option.mode}
                checked={mode === option.mode}
                onChange={() => setMode(option.mode)}
                className="sr-only"
              />
              <span className="font-medium">{option.mode === 'car' ? t.car : t.motorcycle}</span>
              <span className="text-sm text-muted-foreground">
                {option.minFare === option.maxFare
                  ? formatMoney(option.minFare, option.currency)
                  : `${formatMoney(option.minFare, option.currency)} – ${formatMoney(option.maxFare, option.currency)}`}{' '}
                · {option.lines} {option.lines === 1 ? t.line : t.lines}
              </span>
              {option.announced?.length ? (
                <span className="text-sm text-primary">
                  {t.announced.replace(
                    '{times}',
                    option.announced.map((at) => networkClock(at)).join(', '),
                  )}
                </span>
              ) : null}
            </label>
          ))}
        </div>
      </fieldset>

      <fieldset className="flex flex-col gap-2">
        <legend className="text-sm font-medium">{t.when}</legend>
        <div className="grid grid-cols-2 gap-2">
          {(
            [
              ['now', t.now],
              ['later', t.later],
            ] as const
          ).map(([value, label]) => (
            <label
              key={value}
              className={cn(
                'flex cursor-pointer items-center justify-center rounded-lg border px-3 py-3 text-sm font-medium has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring',
                when === value ? 'border-primary bg-primary/5 text-primary' : 'hover:bg-accent',
              )}
            >
              <input
                type="radio"
                name="when"
                value={value}
                checked={when === value}
                onChange={() => setWhen(value)}
                className="sr-only"
              />
              {label}
            </label>
          ))}
        </div>
      </fieldset>
      {when === 'later' ? (
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t.day} htmlFor="stretch-day">
            <Select id="stretch-day" name="day" defaultValue={days[0]?.value}>
              {days.map((day) => (
                <option key={day.value} value={day.value}>
                  {day.label}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={t.time} htmlFor="stretch-time">
            <Input
              id="stretch-time"
              name="time"
              required
              inputMode="numeric"
              pattern="([01][0-9]|2[0-3]):[0-5][0-9]"
              placeholder="06:30"
              maxLength={5}
            />
          </Field>
        </div>
      ) : null}

      <Field label={t.address} htmlFor="stretch-address" hint={t.addressHint}>
        <Input
          id="stretch-address"
          name="address"
          minLength={5}
          maxLength={200}
          placeholder={t.addressPlaceholder}
          autoComplete="street-address"
        />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        {mode === 'car' ? (
          <Field label={t.passengers} htmlFor="stretch-passengers">
            <Select id="stretch-passengers" name="passengers" defaultValue="1">
              {Array.from({ length: MAX_TAXI_PASSENGERS }, (_, i) => i + 1).map((n) => (
                <option key={n} value={n}>
                  {n} {n === 1 ? t.person : t.people}
                </option>
              ))}
            </Select>
          </Field>
        ) : null}
        <Field
          label={phoneRequired ? t.phoneRequired : t.phoneOptional}
          htmlFor="stretch-phone"
          hint={t.phoneHint}
        >
          <Input
            id="stretch-phone"
            name="contactPhone"
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            required={phoneRequired || !!guest}
            defaultValue={phone}
            placeholder="0414-1234567"
          />
        </Field>
      </div>
      <Field label={t.notes} htmlFor="stretch-notes">
        <Textarea
          id="stretch-notes"
          name="notes"
          rows={2}
          maxLength={200}
          placeholder={t.notesPlaceholder}
        />
      </Field>
      <p className="text-sm text-muted-foreground">{t.payNote}</p>
      {guest ? (
        <label className="flex items-start gap-3 text-sm">
          <input type="checkbox" name="acceptTerms" required className="mt-1 h-4 w-4" />
          <span>
            {t.accept}{' '}
            <a href={`/${guest.lang}/legal/terminos`} target="_blank" className="underline">
              {t.terms}
            </a>{' '}
            {t.joiner}{' '}
            <a href={`/${guest.lang}/legal/privacidad`} target="_blank" className="underline">
              {t.privacy}
            </a>
            .
          </span>
        </label>
      ) : null}
      <div>
        <SubmitButton>{mode === 'motorcycle' ? t.askMotorcycle : t.askTaxi}</SubmitButton>
      </div>
    </ActionForm>
  );
}
