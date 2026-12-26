import {
  CURRENCIES,
  DEFAULT_TRIP_PACK_VALIDITY_DAYS,
  formatMoney,
  TRANSPORT_MODE_LABELS,
  TRANSPORT_MODES,
  type OperatingZone,
  type TransportMode,
  type Stop,
  type TripPackProduct,
} from '@vtp/shared-types';
import Link from 'next/link';
import { Suspense } from 'react';
import { PageTitle } from '@/components/layout/page-header';
import { ActionForm, SubmitButton } from '@/components/portal/action-form';
import { Badge } from '@/components/ui/badge';
import { Card, CardTitle, CardContent } from '@/components/ui/card';
import { Input, Select } from '@/components/ui/input';
import { Field } from '@/components/ui/label';
import { apiFetch } from '@/lib/server/api';
import { requirePlatformPermission } from '@/lib/server/session';
import { createTripPackProduct, setTripPackProductActive, updateTripPackProduct } from './actions';

type Query = Record<string, string | string[] | undefined>;

const SALE_FILTERS = [
  ['', 'Todos'],
  ['on', 'En venta'],
  ['off', 'Sin vender'],
] as const;

/** A link of the filter bar that keeps the other filter. */
function filterHref(sale: string, mode: string): string {
  const query = new URLSearchParams();
  if (sale) query.set('venta', sale);
  if (mode) query.set('vehiculo', mode);
  const text = query.toString();
  return `/admin/trip-packs${text ? `?${text}` : ''}`;
}

/**
 * Trip packs the platform sells (ADR-035): the catalog per zone and stretch. The exchange rates
 * their prices are converted with have their own page. Platform admins only.
 */
export default function TripPacksPage({ searchParams }: { searchParams: Promise<Query> }) {
  return (
    <Suspense fallback={null}>
      <Packs searchParams={searchParams} />
    </Suspense>
  );
}

async function Packs({ searchParams }: { searchParams: Promise<Query> }) {
  await requirePlatformPermission('products.manage');
  const query = await searchParams;
  const one = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);
  const sale = one(query.venta) === 'on' || one(query.venta) === 'off' ? one(query.venta)! : '';
  const mode = TRANSPORT_MODES.find((m) => m === one(query.vehiculo)) ?? '';
  const [products, zones, allStops] = await Promise.all([
    apiFetch<TripPackProduct[]>('/admin/trip-pack-products'),
    apiFetch<OperatingZone[]>('/admin/zones'),
    apiFetch<Stop[]>('/admin/stops'),
  ]);
  // Packs are sold per zone (ADR-028), between two of its stops.
  const areas: Area[] = zones.map((z) => ({
    id: z.id,
    name: z.name,
    active: z.status === 'active',
    stops: allStops.filter((s) => s.zoneId === z.id),
  }));
  const onSale = products.filter((p) => p.active).length;
  const modesInUse = TRANSPORT_MODES.filter((m) => products.some((p) => p.mode === m));
  const shown = products.filter(
    (p) =>
      (sale === '' || (sale === 'on') === p.active) && (mode === '' || p.mode === (mode as string)),
  );
  // The catalog grouped by zone, the zones with the most packs first.
  const byZone = new Map<string, { name: string; items: TripPackProduct[] }>();
  for (const p of shown) {
    const group = byZone.get(p.zone.id) ?? { name: p.zone.name, items: [] };
    group.items.push(p);
    byZone.set(p.zone.id, group);
  }
  const groups = [...byZone.values()].sort((a, b) => b.items.length - a.items.length);

  return (
    <>
      <div className="flex flex-col gap-2">
        <Link href="/admin" className="text-sm text-muted-foreground hover:underline">
          ← Revisiones pendientes
        </Link>
        <PageTitle>Paquetes de viajes</PageTitle>
        <p className="text-sm text-muted-foreground">
          Viajes de un tramo de una zona, en un tipo de vehículo, que la plataforma vende por
          adelantado. Sirven en los dos sentidos, vencen y no se devuelven. Cada viaje usado le paga
          a la empresa su tarifa normal del tramo.
        </p>
      </div>

      <div className="grid gap-3 sm:grid-cols-4">
        <Stat label="En venta" value={onSale} />
        <Stat label="Sin vender" value={products.length - onSale} />
        <Stat label="Zonas con paquetes" value={new Set(products.map((p) => p.zone.id)).size} />
        <Link
          href="/admin/exchange-rates"
          className="flex flex-col justify-center rounded-xl border bg-background p-4 text-sm hover:bg-muted"
        >
          <span className="font-medium">Tasas de cambio →</span>
          <span className="text-muted-foreground">Bolívares y reales de los precios.</span>
        </Link>
      </div>

      <Card>
        <CardContent className="flex flex-col gap-4 p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <CardTitle>
              Catálogo · {shown.length}
              {shown.length === products.length ? '' : ` de ${products.length}`}
            </CardTitle>
            {products.length > 0 ? (
              <nav aria-label="Filtros del catálogo" className="flex flex-wrap items-center gap-1">
                {SALE_FILTERS.map(([value, label]) => (
                  <FilterLink key={value} href={filterHref(value, mode)} active={sale === value}>
                    {label}
                  </FilterLink>
                ))}
                {modesInUse.length > 1 ? (
                  <>
                    <span className="mx-1 text-muted-foreground">·</span>
                    <FilterLink href={filterHref(sale, '')} active={mode === ''}>
                      Todos los vehículos
                    </FilterLink>
                    {modesInUse.map((m) => (
                      <FilterLink key={m} href={filterHref(sale, m)} active={mode === m}>
                        {TRANSPORT_MODE_LABELS[m]}
                      </FilterLink>
                    ))}
                  </>
                ) : null}
              </nav>
            ) : null}
          </div>
          {products.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Todavía no hay paquetes. Agrega el primero abajo.
            </p>
          ) : shown.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Ningún paquete coincide con el filtro.{' '}
              <Link href="/admin/trip-packs" className="underline">
                Ver todos
              </Link>
            </p>
          ) : (
            groups.map((group) => (
              <section key={group.name} className="flex flex-col gap-1">
                <h3 className="text-xs font-semibold tracking-wider text-muted-foreground uppercase">
                  {group.name} · {group.items.length}
                </h3>
                <ul className="flex flex-col divide-y rounded-lg border">
                  {group.items.map((p) => (
                    <ProductRow key={p.id} product={p} />
                  ))}
                </ul>
              </section>
            ))
          )}
        </CardContent>
      </Card>

      <Card>
        <CardContent className="flex flex-col gap-4 p-6">
          <details open={products.length === 0} className="group">
            <summary className="cursor-pointer list-none">
              <CardTitle>Nuevo paquete</CardTitle>
              <span className="text-sm text-muted-foreground group-open:hidden">
                Toca para abrir el formulario.
              </span>
            </summary>
            <div className="mt-4">
              {areas.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  Primero crea una zona y asígnale paradas en <Link href="/admin/zones">Zonas</Link>
                  .
                </p>
              ) : (
                <CreateForm areas={areas} />
              )}
            </div>
          </details>
        </CardContent>
      </Card>
    </>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-xl border bg-background p-4">
      <p className="text-2xl font-semibold">{value}</p>
      <p className="text-sm text-muted-foreground">{label}</p>
    </div>
  );
}

function FilterLink({
  href,
  active,
  children,
}: {
  href: string;
  active: boolean;
  children: React.ReactNode;
}) {
  return (
    <Link
      href={href}
      aria-current={active ? 'true' : undefined}
      className={
        active
          ? 'rounded-md bg-muted px-2.5 py-1 text-sm font-medium'
          : 'rounded-md px-2.5 py-1 text-sm text-muted-foreground hover:bg-muted'
      }
    >
      {children}
    </Link>
  );
}

function ProductRow({ product: p }: { product: TripPackProduct }) {
  return (
    <li className="flex flex-col gap-2 p-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <p className="font-medium">
              {p.trips} viajes · {p.stops[0].city} ↔ {p.stops[1].city}
            </p>
            <Badge variant="outline">{TRANSPORT_MODE_LABELS[p.mode as TransportMode]}</Badge>
            {p.active ? (
              <Badge variant="success">En venta</Badge>
            ) : (
              <Badge variant="secondary">No se vende</Badge>
            )}
          </div>
          <p className="text-sm text-muted-foreground">
            {formatMoney(p.price, p.currency)} ({formatMoney(p.unitPrice, p.currency)} por viaje) ·
            vence a los {p.validityDays} días
          </p>
          <p className="text-sm text-muted-foreground">
            {p.maxFare
              ? `La plataforma paga a la empresa hasta ${formatMoney(p.maxFare, p.currency)} por viaje usado.`
              : 'Sin tope: la plataforma paga la tarifa de cada empresa, aunque la suba.'}
          </p>
        </div>
        <ActionForm
          action={setTripPackProductActive}
          hidden={{ productId: p.id, active: String(!p.active) }}
        >
          <SubmitButton
            size="sm"
            variant="outline"
            confirm={
              p.active
                ? 'El paquete deja de ofrecerse a los pasajeros. Los que ya lo compraron conservan sus viajes.'
                : undefined
            }
            confirmTitle="¿Dejar de vender el paquete?"
            confirmLabel="Sí, dejar de vender"
          >
            {p.active ? 'Dejar de vender' : 'Vender'}
          </SubmitButton>
        </ActionForm>
      </div>
      <details className="text-sm">
        <summary className="w-fit cursor-pointer text-primary hover:underline">Editar</summary>
        <div className="mt-3 rounded-lg border bg-muted/30 p-3">
          <p className="mb-3 text-xs text-muted-foreground">
            Los paquetes ya comprados conservan las condiciones con que se vendieron.
          </p>
          <ActionForm action={updateTripPackProduct} hidden={{ productId: p.id }}>
            <div className="grid gap-3 sm:grid-cols-4">
              <Field label="Viajes" htmlFor={`trips-${p.id}`}>
                <Input
                  id={`trips-${p.id}`}
                  name="trips"
                  type="number"
                  min={2}
                  max={100}
                  defaultValue={p.trips}
                  required
                />
              </Field>
              <Field label={`Precio (${p.currency})`} htmlFor={`price-${p.id}`}>
                <Input
                  id={`price-${p.id}`}
                  name="price"
                  inputMode="decimal"
                  defaultValue={String(Number(p.price))}
                  required
                />
              </Field>
              <Field label="Vigencia (días)" htmlFor={`validity-${p.id}`}>
                <Input
                  id={`validity-${p.id}`}
                  name="validityDays"
                  type="number"
                  min={1}
                  max={365}
                  defaultValue={p.validityDays}
                  required
                />
              </Field>
              <Field label="Tope por viaje" htmlFor={`max-${p.id}`}>
                <Input
                  id={`max-${p.id}`}
                  name="maxFare"
                  inputMode="decimal"
                  defaultValue={p.maxFare ? String(Number(p.maxFare)) : ''}
                  placeholder="Sin tope"
                />
              </Field>
            </div>
            <div>
              <SubmitButton size="sm">Guardar cambios</SubmitButton>
            </div>
          </ActionForm>
        </div>
      </details>
    </li>
  );
}

function CreateForm({ areas }: { areas: Area[] }) {
  return (
    <ActionForm action={createTripPackProduct} resetOnSuccess>
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Desde" htmlFor="stopA" hint="El paquete sirve en los dos sentidos.">
          <StopSelect id="stopA" areas={areas} />
        </Field>
        <Field label="Hasta" htmlFor="stopB">
          <StopSelect id="stopB" areas={areas} />
        </Field>
        <Field label="Zona" htmlFor="zoneId">
          <Select id="zoneId" name="zoneId" required>
            {areas.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
                {a.active ? '' : ' (no vende)'}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Vehículo" htmlFor="mode">
          <Select id="mode" name="mode" defaultValue="bus">
            {TRANSPORT_MODES.map((m) => (
              <option key={m} value={m}>
                {TRANSPORT_MODE_LABELS[m]}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Viajes" htmlFor="trips">
          <Input id="trips" name="trips" type="number" min={2} max={100} required />
        </Field>
        <div className="flex items-end gap-2">
          <Field label="Precio" htmlFor="price">
            <Input id="price" name="price" inputMode="decimal" required />
          </Field>
          <Select name="currency" aria-label="Moneda" defaultValue="USD" className="w-24">
            {CURRENCIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </Select>
        </div>
        <Field label="Vigencia (días)" htmlFor="validityDays">
          <Input
            id="validityDays"
            name="validityDays"
            type="number"
            min={1}
            max={365}
            defaultValue={DEFAULT_TRIP_PACK_VALIDITY_DAYS}
          />
        </Field>
        <Field label="Tope por viaje (opcional)" htmlFor="maxFare">
          <Input id="maxFare" name="maxFare" inputMode="decimal" placeholder="Sin tope" />
        </Field>
      </div>
      <div>
        <SubmitButton>Agregar al catálogo</SubmitButton>
      </div>
    </ActionForm>
  );
}

interface Area {
  id: string;
  name: string;
  active: boolean;
  stops: Stop[];
}

function StopSelect({ id, areas }: { id: string; areas: Area[] }) {
  return (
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
}
