import {
  todayInVenezuela,
  type Locale,
  type OperatingZone,
  type Stop,
  type StretchOption,
} from '@vtp/shared-types';
import { StretchRequestForm, type StretchAction } from '@/components/portal/stretch-request-form';
import { Alert } from '@/components/ui/alert';
import { Card, CardContent } from '@/components/ui/card';
import { Select } from '@/components/ui/input';
import { Field } from '@/components/ui/label';
import type { Messages } from '@/i18n/messages';
import { currentTime } from '@/lib/clock';
import { apiRequest } from '@/lib/server/api';

/**
 * Step 1 (a GET form): the two stops of a zone; step 2: the vehicles that ride the stretch and the
 * request. Used by the portal (signed in) and by the public page (no account), so the texts, the
 * address of the GET form and the Server Action come from the caller.
 */
export async function StretchSection({
  query,
  zones,
  t,
  locale,
  path,
  hidden,
  action,
  phone,
  phoneRequired,
  guest,
}: {
  query: Record<string, string | string[] | undefined>;
  zones: OperatingZone[];
  t: Messages['taxiStretch'];
  locale: Locale;
  /** Where the stops form is sent (the same page). */
  path: string;
  /** Fixed query fields of that page (`tipo=tramo` in the portal). */
  hidden: Record<string, string>;
  action: StretchAction;
  phone?: string;
  phoneRequired: boolean;
  /** A visitor with no account: shows the Terms checkbox and the language of the form. */
  guest?: { lang: string };
}) {
  const one = (value: string | string[] | undefined) => (typeof value === 'string' ? value : '');
  const zone = zones.find((z) => z.id === one(query.zona)) ?? zones[0]!;
  const stops = (
    await apiRequest<Stop[]>(`/stops?zoneId=${zone.id}`, { auth: false }).catch(() => [] as Stop[])
  ).sort((a, b) => a.city.localeCompare(b.city, 'es') || a.name.localeCompare(b.name, 'es'));
  const from = stops.find((s) => s.id === one(query.desde))?.id ?? '';
  const to = stops.find((s) => s.id === one(query.hasta) && s.id !== from)?.id ?? '';
  const options =
    from && to
      ? await apiRequest<StretchOption[]>(`/taxi/stretch-options?from=${from}&to=${to}`, {
          auth: false,
        }).catch(() => [] as StretchOption[])
      : null;
  const now = currentTime();
  const days = Array.from({ length: 7 }, (_, i) => {
    const value = todayInVenezuela(new Date(now + i * 86_400_000));
    return {
      value,
      label: new Intl.DateTimeFormat(
        locale === 'pt-BR' ? 'pt-BR' : locale === 'en' ? 'en' : 'es-VE',
        {
          weekday: 'long',
          day: 'numeric',
          month: 'long',
          timeZone: 'UTC',
        },
      ).format(new Date(`${value}T12:00:00Z`)),
    };
  });
  const stopOptions = (
    <>
      <option value="">{t.pickStop}</option>
      {stops.map((s) => (
        <option key={s.id} value={s.id}>
          {s.name} · {s.city}
        </option>
      ))}
    </>
  );
  return (
    <Card>
      <CardContent className="flex flex-col gap-5 p-6">
        <form method="get" action={path} className="flex flex-col gap-4">
          {Object.entries(hidden).map(([name, value]) => (
            <input key={name} type="hidden" name={name} value={value} />
          ))}
          {zones.length > 1 ? (
            <Field label={t.zone} htmlFor="stretch-zone">
              <Select id="stretch-zone" name="zona" defaultValue={zone.id}>
                {zones.map((z) => (
                  <option key={z.id} value={z.id}>
                    {z.name}
                  </option>
                ))}
              </Select>
            </Field>
          ) : (
            <p className="text-sm text-muted-foreground">{zone.name}</p>
          )}
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={t.from} htmlFor="stretch-from">
              <Select id="stretch-from" name="desde" required defaultValue={from}>
                {stopOptions}
              </Select>
            </Field>
            <Field label={t.to} htmlFor="stretch-to">
              <Select id="stretch-to" name="hasta" required defaultValue={to}>
                {stopOptions}
              </Select>
            </Field>
          </div>
          <div>
            <button
              type="submit"
              className="rounded-md border px-4 py-2 text-sm font-medium hover:bg-accent"
            >
              {t.seeOptions}
            </button>
          </div>
        </form>
        {options === null ? (
          from && !to ? (
            <Alert>{t.sameStop}</Alert>
          ) : null
        ) : options.length === 0 ? (
          <Alert>{t.none}</Alert>
        ) : (
          <StretchRequestForm
            key={`${from}-${to}`}
            fromStopId={from}
            toStopId={to}
            options={options}
            days={days}
            phone={phone}
            phoneRequired={phoneRequired}
            t={t}
            action={action}
            guest={guest}
          />
        )}
      </CardContent>
    </Card>
  );
}
