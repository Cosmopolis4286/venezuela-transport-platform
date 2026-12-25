import { longDate, type RateHistory, type RateHistorySeries } from '@vtp/shared-types';
import { ArrowDown, ArrowUp, Minus } from 'lucide-react';
import { Card, CardContent, CardDescription, CardTitle } from '@/components/ui/card';
import { apiFetch } from '@/lib/server/api';

const NAMES = {
  VES: { title: 'Bolívares (Bs.) · BCV', unit: 'Bs. por dólar' },
  BRL: { title: 'Reales (R$) · Banco Central do Brasil', unit: 'R$ por dólar' },
} as const;

const number = (value: string | number) =>
  Number(value).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 4 });

/** `+1,25 %` / `−0,40 %` / `0,00 %`: the sign is written, so it never depends on the color. */
export function formatChange(pct: number | null): string {
  if (pct === null) return '—';
  if (pct === 0) return '0,00 %';
  const text = Math.abs(pct).toLocaleString('es-VE', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return `${pct > 0 ? '+' : '−'}${text} %`;
}

function Change({ pct }: { pct: number | null }) {
  const Icon = pct === null || pct === 0 ? Minus : pct > 0 ? ArrowUp : ArrowDown;
  // A dollar that costs more (up) is the move worth noticing; down is good news for buyers.
  const tone =
    pct === null || pct === 0
      ? 'text-muted-foreground'
      : pct > 0
        ? 'text-amber-700 dark:text-amber-400'
        : 'text-teal-700 dark:text-teal-400';
  return (
    <span className={`inline-flex items-center gap-0.5 font-medium tabular-nums ${tone}`}>
      <Icon className="h-3.5 w-3.5" aria-hidden />
      {formatChange(pct)}
    </span>
  );
}

/** A tiny line of the rate over the days shown, oldest on the left. */
function Sparkline({ series }: { series: RateHistorySeries }) {
  const values = [...series.points].reverse().map((p) => Number(p.unitsPerUsd));
  if (values.length < 2) return null;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const w = 240;
  const h = 48;
  const path = values
    .map(
      (v, i) =>
        `${i === 0 ? 'M' : 'L'}${((i / (values.length - 1)) * w).toFixed(1)},${(h - 4 - ((v - min) / span) * (h - 8)).toFixed(1)}`,
    )
    .join(' ');
  return (
    <svg
      viewBox={`0 0 ${w} ${h}`}
      className="h-12 w-full max-w-60 text-primary"
      role="img"
      aria-label={`Evolución de los últimos ${values.length} días: de ${number(values[0]!)} a ${number(values.at(-1)!)}`}
    >
      <path d={path} fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
    </svg>
  );
}

function SeriesCard({ series }: { series: RateHistorySeries }) {
  const name = NAMES[series.currency];
  const latest = series.points[0];
  return (
    <div className="flex flex-col gap-3 rounded-lg border p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-sm font-medium">{name.title}</p>
          {latest ? (
            <>
              <p className="text-2xl font-bold tabular-nums">
                {number(latest.unitsPerUsd)}{' '}
                <span className="text-sm font-normal text-muted-foreground">{name.unit}</span>
              </p>
              <p className="text-xs text-muted-foreground">Del {longDate(latest.date)}</p>
            </>
          ) : (
            <p className="text-sm text-muted-foreground">Todavía no hay tasas guardadas.</p>
          )}
        </div>
        <Sparkline series={series} />
      </div>
      {latest ? (
        <dl className="grid grid-cols-3 gap-2 text-sm">
          {(
            [
              ['Día anterior', series.changeDayPct],
              ['7 días', series.change7Pct],
              ['30 días', series.change30Pct],
            ] as const
          ).map(([label, pct]) => (
            <div key={label} className="rounded-md bg-muted/50 p-2">
              <dt className="text-xs text-muted-foreground">{label}</dt>
              <dd>
                <Change pct={pct} />
              </dd>
            </div>
          ))}
        </dl>
      ) : null}
      {series.points.length > 0 ? (
        <details className="text-sm">
          <summary className="cursor-pointer font-medium text-primary">
            Ver el histórico ({series.points.length} días)
          </summary>
          <div className="mt-2 max-h-72 overflow-auto rounded-md border">
            <table className="w-full text-left">
              <thead className="sticky top-0 bg-muted text-xs text-muted-foreground">
                <tr>
                  <th className="px-3 py-1.5 font-medium">Fecha</th>
                  <th className="px-3 py-1.5 text-right font-medium">Tasa</th>
                  <th className="px-3 py-1.5 text-right font-medium">Variación</th>
                </tr>
              </thead>
              <tbody>
                {series.points.map((point) => (
                  <tr key={point.date} className="border-t">
                    <td className="px-3 py-1.5">{longDate(point.date)}</td>
                    <td className="px-3 py-1.5 text-right tabular-nums">
                      {number(point.unitsPerUsd)}
                    </td>
                    <td className="px-3 py-1.5 text-right">
                      <Change pct={point.changePct} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      ) : null}
    </div>
  );
}

/** The official rates by day with how much they moved (ADR-275): shown to operators and staff. */
export async function RateHistoryPanel({ days = 30 }: { days?: number }) {
  let history: RateHistory | null = null;
  try {
    history = await apiFetch<RateHistory>(`/exchange-rates/history?days=${days}`, { auth: false });
  } catch {
    history = null;
  }
  return (
    <Card>
      <CardContent className="flex flex-col gap-4 p-6">
        <div className="flex flex-col gap-1">
          <CardTitle>Histórico y variación</CardTitle>
          <CardDescription>
            Las tasas oficiales de los últimos {days} días. Una subida significa que el dólar cuesta
            más en esa moneda.
          </CardDescription>
        </div>
        {history ? (
          <div className="grid gap-4 lg:grid-cols-2">
            {history.series.map((series) => (
              <SeriesCard key={series.currency} series={series} />
            ))}
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">No se pudo cargar el histórico ahora.</p>
        )}
      </CardContent>
    </Card>
  );
}
