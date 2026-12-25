import {
  TRANSPORT_MODE_LABELS,
  TRANSPORT_MODES,
  type OfficialFare,
  type OfficialFareViolation,
  type OperatingZone,
  type Stop,
} from '@vtp/shared-types';
import Link from 'next/link';
import { AlertTriangle, ListChecks } from 'lucide-react';
import { PageTitle } from '@/components/layout/page-header';
import { PortalStat, PortalStats } from '@/components/layout/portal-stat';
import { ActionForm, SubmitButton } from '@/components/portal/action-form';
import { Button } from '@/components/ui/button';
import { Card, CardDescription, CardTitle, CardContent } from '@/components/ui/card';
import { Input, Select } from '@/components/ui/input';
import { Field } from '@/components/ui/label';
import { formatDate } from '@/lib/labels';
import { apiFetch } from '@/lib/server/api';
import { requirePlatformPermission } from '@/lib/server/session';
import { removeOfficialFare, setOfficialFare } from './actions';

/**
 * Official fares (ADR-060): the municipality's fare of each stretch, in US$ and per vehicle type.
 * Passengers see it next to each line's price; lines above it are flagged here and in their portal.
 */
/** How far above the official fare a line charges, in percent (null: no US$ figure to compare). */
const overPercent = (v: OfficialFareViolation): number | null => {
  const charged = Number(v.fareUsd ?? (v.fare.currency === 'USD' ? v.fare.amount : NaN));
  const official = Number(v.officialAmount);
  return Number.isFinite(charged) && official > 0
    ? Math.round(((charged - official) / official) * 100)
    : null;
};

export default async function OfficialFaresPage({
  searchParams,
}: PageProps<'/admin/official-fares'>) {
  await requirePlatformPermission('zones.manage');
  const { mode: modeParam } = await searchParams;
  const mode = TRANSPORT_MODES.find((m) => m === modeParam) ?? '';
  const [fares, above, zones, allStops] = await Promise.all([
    apiFetch<OfficialFare[]>('/admin/official-fares'),
    apiFetch<OfficialFareViolation[]>('/admin/official-fares/above'),
    apiFetch<OperatingZone[]>('/admin/zones'),
    apiFetch<Stop[]>('/admin/stops'),
  ]);
  // The ones that overcharge the most come first.
  above.sort((a, b) => (overPercent(b) ?? -1) - (overPercent(a) ?? -1));
  const shownFares = mode ? fares.filter((fare) => fare.mode === mode) : fares;
  const areas = zones.map((z) => ({
    id: z.id,
    name: z.name,
    stops: allStops.filter((s) => s.zoneId === z.id),
  }));
  const stopSelect = (id: string) => (
    <Select id={id} name={id} required defaultValue="">
      <option value="">Elige la parada</option>
      {areas.map((area) => (
        <optgroup key={area.id} label={area.name}>
          {area.stops.map((s) => (
            <option key={s.id} value={s.id}>
              {s.city} · {s.name}
            </option>
          ))}
        </optgroup>
      ))}
    </Select>
  );

  return (
    <>
      <div className="flex flex-col gap-2">
        <Link href="/admin" className="text-sm text-muted-foreground hover:underline">
          ← Revisiones pendientes
        </Link>
        <PageTitle>Tarifas oficiales</PageTitle>
        <p className="text-sm text-muted-foreground">
          La tarifa que fija la alcaldía para cada tramo, en dólares y por tipo de vehículo. Sirve
          en los dos sentidos. El pasajero la ve junto al precio de cada línea y se marca a la que
          cobra más; no se bloquea ninguna venta. Si un precio está en bolívares se compara con la
          tasa del BCV de hoy.
        </p>
      </div>

      <PortalStats>
        <PortalStat icon={ListChecks} tint="blue" label="Tarifas cargadas" value={fares.length} />
        <PortalStat
          icon={AlertTriangle}
          tint="amber"
          label="Líneas que cobran más"
          value={above.length}
          tone={above.length ? 'warning' : 'default'}
          note={
            above.length && overPercent(above[0]!) !== null
              ? `La que más: +${overPercent(above[0]!)} % sobre la oficial`
              : 'Ninguna supera la tarifa oficial'
          }
        />
      </PortalStats>

      <Card>
        <CardContent className="flex flex-col gap-4 p-6">
          <CardTitle>Agregar o cambiar una tarifa</CardTitle>
          <CardDescription>
            Si el tramo y el tipo de vehículo ya tienen tarifa, esta la reemplaza.
          </CardDescription>
          <ActionForm action={setOfficialFare} resetOnSuccess>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Desde" htmlFor="stopA">
                {stopSelect('stopA')}
              </Field>
              <Field label="Hasta" htmlFor="stopB">
                {stopSelect('stopB')}
              </Field>
              <Field label="Tipo de vehículo" htmlFor="mode">
                <Select id="mode" name="mode" defaultValue="bus">
                  {TRANSPORT_MODES.map((mode) => (
                    <option key={mode} value={mode}>
                      {TRANSPORT_MODE_LABELS[mode]}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Tarifa oficial (US$)" htmlFor="amount">
                <Input id="amount" name="amount" inputMode="decimal" required placeholder="2.30" />
              </Field>
            </div>
            <Field label="De dónde sale (opcional)" htmlFor="note">
              <Input
                id="note"
                name="note"
                maxLength={200}
                placeholder="Ordenanza de la alcaldía, noviembre 2026"
              />
            </Field>
            <div>
              <SubmitButton>Guardar tarifa</SubmitButton>
            </div>
          </ActionForm>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="flex flex-col gap-4 p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <CardTitle>
              Tarifas cargadas · {shownFares.length}
              {shownFares.length !== fares.length ? ` de ${fares.length}` : ''}
            </CardTitle>
            <form className="flex gap-2" role="search">
              <Select
                name="mode"
                className="w-auto"
                defaultValue={mode}
                aria-label="Tipo de vehículo"
              >
                <option value="">Todos los vehículos</option>
                {TRANSPORT_MODES.map((m) => (
                  <option key={m} value={m}>
                    {TRANSPORT_MODE_LABELS[m]}
                  </option>
                ))}
              </Select>
              <Button type="submit" variant="outline">
                Filtrar
              </Button>
            </form>
          </div>
          {shownFares.length === 0 ? (
            <CardDescription>
              {fares.length
                ? 'No hay tarifas de ese tipo de vehículo.'
                : 'Todavía no hay tarifas oficiales.'}
            </CardDescription>
          ) : (
            <ul className="flex flex-col divide-y">
              {shownFares.map((fare) => (
                <li
                  key={fare.id}
                  className="flex flex-wrap items-center justify-between gap-3 py-3"
                >
                  <div className="flex flex-col">
                    <span className="font-medium">
                      {fare.stops[0].name} ↔ {fare.stops[1].name} ·{' '}
                      {TRANSPORT_MODE_LABELS[fare.mode]}
                    </span>
                    <span className="text-sm text-muted-foreground">
                      US$ {fare.amount}
                      {fare.note ? ` · ${fare.note}` : ''} · actualizada{' '}
                      {formatDate(fare.updatedAt)}
                    </span>
                  </div>
                  <ActionForm action={removeOfficialFare} hidden={{ fareId: fare.id }}>
                    <SubmitButton
                      confirm="Se quita esta tarifa oficial de la lista."
                      confirmTitle="¿Quitar la tarifa?"
                      confirmLabel="Sí, quitar"
                      size="sm"
                      variant="outline"
                    >
                      Quitar
                    </SubmitButton>
                  </ActionForm>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardContent className="flex flex-col gap-4 p-6">
          <div className="flex flex-col gap-1">
            <CardTitle>Líneas que cobran más · {above.length}</CardTitle>
            <CardDescription>
              Rutas activas cuyo precio, hoy, supera la tarifa oficial de su tramo. Escríbele a la
              empresa; ellas también lo ven en su portal.
            </CardDescription>
          </div>
          {above.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Ninguna línea supera las tarifas cargadas.
            </p>
          ) : (
            <ul className="flex flex-col divide-y text-sm">
              {above.map((v) => (
                <li
                  key={`${v.route.id}:${v.from.id}:${v.to.id}`}
                  className="flex flex-wrap justify-between gap-2 py-2"
                >
                  <span>
                    <strong>{v.organization.name}</strong> · {v.route.name} · {v.from.name} →{' '}
                    {v.to.name}
                  </span>
                  <span className="text-destructive">
                    cobra {v.fare.amount} {v.fare.currency}
                    {v.fareUsd && v.fare.currency !== 'USD' ? ` (≈ US$ ${v.fareUsd})` : ''} ·
                    oficial US$ {v.officialAmount}
                    {overPercent(v) !== null ? ` · +${overPercent(v)} %` : ''}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </>
  );
}
