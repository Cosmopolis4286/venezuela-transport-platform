import {
  formatMoney,
  toUsd,
  toVes,
  type Currency,
  type Locale,
  type VesRate,
} from '@vtp/shared-types';
import { fill } from '@/lib/checkout';
import { cn } from '@/lib/utils';

/**
 * An amount with its other currency underneath: dollars always show the bolívar equivalent at the
 * BCV rate; a bolívar fare shows the dollar hint. Without a rate only the amount itself shows.
 */
export function Money({
  amount,
  currency,
  rate,
  locale,
  usdHint,
  align = 'right',
  className,
  secondaryClassName = 'text-muted-foreground',
}: {
  amount: string;
  currency: Currency;
  rate: VesRate | null;
  locale: Locale;
  /** Template with `{amount}`, e.g. "≈ US$ {amount}". */
  usdHint: string;
  align?: 'left' | 'right';
  className?: string;
  /** Colour of the second currency line (for dark backgrounds). */
  secondaryClassName?: string;
}) {
  const ves = currency === 'USD' ? toVes(amount, currency, rate) : null;
  const usd = currency === 'VES' ? toUsd(amount, currency, rate) : null;
  const secondary = ves
    ? `≈ ${formatMoney(ves, 'VES', locale)}`
    : usd
      ? fill(usdHint, { amount: formatMoney(usd, 'USD', locale).replace('US$ ', '') })
      : null;
  return (
    <span
      className={cn(
        'inline-flex flex-col',
        align === 'right' ? 'items-end' : 'items-start',
        className,
      )}
    >
      <span>{formatMoney(amount, currency, locale)}</span>
      {secondary ? (
        <span className={cn('text-xs font-normal', secondaryClassName)}>{secondary}</span>
      ) : null}
    </span>
  );
}

/** The rate behind the bolívar amounts, or why there is none. */
export function RateNote({
  rate,
  locale,
  note,
  approx,
  missing,
}: {
  rate: VesRate | null;
  locale: Locale;
  note: string;
  approx: string;
  missing: string;
}) {
  if (!rate) return <p className="text-xs text-muted-foreground">{missing}</p>;
  return (
    <p className="text-xs text-muted-foreground">
      {fill(note, {
        rate: Number(rate.unitsPerUsd).toLocaleString(locale, { maximumFractionDigits: 4 }),
        date: rate.date,
      })}{' '}
      {approx}
    </p>
  );
}
