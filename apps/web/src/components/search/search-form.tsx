import { Calendar, MapPin, Search } from 'lucide-react';
import { INTL_LOCALES, todayInVenezuela, type Locale, type Stop } from '@vtp/shared-types';
import { Button } from '@/components/ui/button';
import { Input, Select } from '@/components/ui/input';
import { Field } from '@/components/ui/label';
import { MESSAGES } from '@/i18n/messages';
import { getStops } from '@/lib/server/network';
import { StopPairGuard } from './stop-pair-guard';
import { SwapStops } from './swap-stops';
import { NearMe, type NearMeStop } from './near-me';

function StopOptions({ stops, collator }: { stops: Stop[]; collator: string }) {
  const states = [...new Set(stops.map((s) => s.state))].sort((a, b) =>
    a.localeCompare(b, collator),
  );
  return states.map((state) => (
    <optgroup key={state} label={state}>
      {stops
        .filter((s) => s.state === state)
        .map((s) => (
          <option key={s.id} value={s.id}>
            {s.city} · {s.name}
          </option>
        ))}
    </optgroup>
  ));
}

/** Plain GET form to the search page (`action`): works without JavaScript and gives shareable result URLs. */
export async function SearchForm({
  from = '',
  to = '',
  date,
  locale,
  action,
}: {
  from?: string;
  to?: string;
  date?: string;
  locale: Locale;
  /** The page the form sends to: the public search or the portal one. */
  action: string;
}) {
  const stops = await getStops();
  const t = MESSAGES[locale];
  const today = todayInVenezuela();
  const collator = INTL_LOCALES[locale];
  const located = stops.flatMap((s): NearMeStop[] =>
    s.latitude !== null && s.longitude !== null
      ? [{ id: s.id, name: s.name, city: s.city, latitude: s.latitude, longitude: s.longitude }]
      : [],
  );
  const field = 'h-12 border-0 bg-muted/60 pl-10 text-base';
  return (
    <form
      action={action}
      role="search"
      className="grid gap-4 rounded-2xl border bg-card p-5 shadow-lg sm:grid-cols-[1fr_auto_1fr_11rem] sm:items-end sm:gap-x-3"
    >
      <Field label={t.form.origin} htmlFor="from">
        <div className="relative">
          <MapPin className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Select id="from" name="from" required defaultValue={from} className={field}>
            <option value="">{t.form.fromPlaceholder}</option>
            <StopOptions stops={stops} collator={collator} />
          </Select>
        </div>
      </Field>
      <div className="hidden h-12 items-center sm:flex">
        <SwapStops label={t.form.swap} />
      </div>
      <Field label={t.form.destination} htmlFor="to">
        <div className="relative">
          <MapPin className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Select id="to" name="to" required defaultValue={to} className={field}>
            <option value="">{t.form.toPlaceholder}</option>
            <StopOptions stops={stops} collator={collator} />
          </Select>
        </div>
      </Field>
      <Field label={t.form.date} htmlFor="date">
        <div className="relative">
          <Calendar className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            id="date"
            name="date"
            type="date"
            required
            min={today}
            defaultValue={date ?? today}
            className={field}
          />
        </div>
      </Field>
      <div className="flex flex-wrap items-center justify-between gap-3 sm:col-span-full">
        <div className="flex flex-col gap-1">
          {located.length > 0 ? (
            <NearMe
              stops={located}
              labels={{
                button: t.form.nearMe,
                none: t.form.nearNone,
                failed: t.form.nearFailed,
                privacy: t.form.nearPrivacy,
                nearest: t.form.nearest,
              }}
            />
          ) : null}
        </div>
        <Button type="submit" size="lg" className="h-12 px-8 text-base">
          <Search className="h-4 w-4" />
          {t.form.submit}
        </Button>
      </div>
      <StopPairGuard message={t.results.sameStop} />
    </form>
  );
}
