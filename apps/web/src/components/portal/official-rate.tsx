import {
  BCV_RATE_SOURCE_LABELS,
  BRL_RATE_SOURCE_LABELS,
  longDate,
  type BcvRate,
  type BrlRate,
} from '@vtp/shared-types';
import { Alert } from '@/components/ui/alert';
import { formatDateTime } from '@/lib/labels';
import { apiFetch } from '@/lib/server/api';

/**
 * Bolívar prices always use the BCV's official rate, fetched by the API every few hours
 * (ADR-048): shown here instead of a field to type it.
 */
export async function OfficialRate() {
  const [{ rate }, { rate: brl }] = await Promise.all([
    apiFetch<{ rate: BcvRate | null }>('/exchange-rates/official', { auth: false }),
    apiFetch<{ rate: BrlRate | null }>('/exchange-rates/official-brl', { auth: false }),
  ]);
  return (
    <div className="flex flex-col gap-3">
      <OfficialBolivar rate={rate} />
      <OfficialReal rate={brl} />
    </div>
  );
}

/** PIX amounts use the PTAX rate of Brazil's central bank while it is recent (ADR-227). */
function OfficialReal({ rate }: { rate: BrlRate | null }) {
  if (!rate) {
    return (
      <p className="rounded-md border bg-muted/40 p-3 text-sm text-muted-foreground">
        <span className="font-medium text-foreground">Reales (R$):</span> todavía no hay una tasa
        oficial reciente; se usa la tasa escrita a mano, y sin ella PIX no se ofrece. Se actualiza
        sola cada pocas horas.
      </p>
    );
  }
  return (
    <div className="rounded-md border bg-muted/40 p-3 text-sm">
      <p>
        <span className="font-medium">Reales (R$):</span> tasa oficial,{' '}
        <span className="font-medium">
          {Number(rate.unitsPerUsd).toLocaleString('es-VE', { maximumFractionDigits: 4 })} R$ por
          dólar
        </span>
        , del {longDate(rate.date)}.
      </p>
      <p className="text-xs text-muted-foreground">
        Se actualiza sola · {BRL_RATE_SOURCE_LABELS[rate.source]} · revisada el{' '}
        {formatDateTime(rate.updatedAt)}
      </p>
    </div>
  );
}

function OfficialBolivar({ rate }: { rate: BcvRate | null }) {
  if (!rate) {
    return (
      <Alert variant="destructive">
        No hay una tasa reciente del BCV, así que no se ofrece pagar en bolívares. Se actualiza sola
        cada pocas horas; si persiste, avisa a la administración de la plataforma.
      </Alert>
    );
  }
  return (
    <div className="rounded-md border bg-muted/40 p-3 text-sm">
      <p>
        <span className="font-medium">Bolívares (Bs.):</span> tasa oficial del BCV,{' '}
        <span className="font-medium">
          {Number(rate.unitsPerUsd).toLocaleString('es-VE', { maximumFractionDigits: 4 })} Bs. por
          dólar
        </span>
        , vigente desde el {longDate(rate.date)}.
      </p>
      <p className="text-xs text-muted-foreground">
        Se actualiza sola · {BCV_RATE_SOURCE_LABELS[rate.source]} · revisada el{' '}
        {formatDateTime(rate.updatedAt)}
      </p>
    </div>
  );
}
