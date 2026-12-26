import {
  STOP_KIND_LABELS,
  STOP_KINDS,
  ZONE_STATUS_LABELS,
  type OperatingZone,
  type Stop,
} from '@vtp/shared-types';
import Link from 'next/link';
import { PageTitle } from '@/components/layout/page-header';
import { PortalStat, PortalStats } from '@/components/layout/portal-stat';
import { ActionForm, SubmitButton } from '@/components/portal/action-form';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardDescription, CardTitle, CardContent } from '@/components/ui/card';
import { ActiveFilters, Pagination } from '@/components/ui/data-table';
import { Input, Select } from '@/components/ui/input';
import { Field } from '@/components/ui/label';
import { apiFetch } from '@/lib/server/api';
import { requirePlatformPermission } from '@/lib/server/session';
import { createStop, editStop, setStopActive, setStopZone } from '../actions';

const PAGE_SIZE = 25;
const BASE = '/admin/stops';
const STATES = {
  active: 'Activas',
  inactive: 'Inactivas',
  nolocation: 'Sin ubicación',
  nozone: 'Sin zona',
} as const;

export default async function StopsPage({ searchParams }: PageProps<'/admin/stops'>) {
  await requirePlatformPermission('network.manage');
  const params = await searchParams;
  const one = (key: string) => (typeof params[key] === 'string' ? (params[key] as string) : '');
  const query = one('q').trim().slice(0, 80);
  const kind = STOP_KINDS.find((k) => k === one('kind')) ?? '';
  const zoneId = one('zone');
  const state =
    (Object.keys(STATES) as (keyof typeof STATES)[]).find((k) => k === one('state')) ?? '';
  const page = Math.max(1, Number.parseInt(one('page'), 10) || 1);
  const [all, zones] = await Promise.all([
    apiFetch<Stop[]>('/admin/stops'),
    apiFetch<OperatingZone[]>('/admin/zones'),
  ]);
  // The cards count the whole catalog; the list is what the filters leave.
  const needle = query.toLowerCase();
  const stops = all.filter(
    (stop) =>
      (!needle || `${stop.name} ${stop.city}`.toLowerCase().includes(needle)) &&
      (!kind || stop.kind === kind) &&
      (!zoneId || (zoneId === 'none' ? !stop.zoneId : stop.zoneId === zoneId)) &&
      (!state ||
        (state === 'active' && stop.active) ||
        (state === 'inactive' && !stop.active) ||
        (state === 'nolocation' && stop.latitude === null) ||
        (state === 'nozone' && !stop.zoneId)),
  );
  const shown = stops.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const hrefWith = (change: Record<string, string>) => {
    const next = new URLSearchParams();
    const values = { q: query, kind, zone: zoneId, state, ...change };
    for (const [key, value] of Object.entries(values)) if (value) next.set(key, value);
    const text = next.toString();
    return text ? `${BASE}?${text}` : BASE;
  };
  const zoneName = (id: string) => zones.find((zone) => zone.id === id)?.name ?? 'Zona';
  const activeFilters = [
    query && { label: 'Búsqueda', value: query, removeHref: hrefWith({ q: '' }) },
    kind && { label: 'Tipo', value: STOP_KIND_LABELS[kind], removeHref: hrefWith({ kind: '' }) },
    zoneId && {
      label: 'Zona',
      value: zoneId === 'none' ? 'Sin zona' : zoneName(zoneId),
      removeHref: hrefWith({ zone: '' }),
    },
    state && { label: 'Estado', value: STATES[state], removeHref: hrefWith({ state: '' }) },
  ].filter((filter): filter is { label: string; value: string; removeHref: string } => !!filter);
  const zoneById = new Map(zones.map((zone) => [zone.id, zone]));

  return (
    <>
      <div className="flex flex-col gap-2">
        <Link href="/admin" className="text-sm text-muted-foreground hover:underline">
          ← Revisiones pendientes
        </Link>
        <PageTitle>Terminales y paradas</PageTitle>
        <p className="text-sm text-muted-foreground">
          Catálogo común sobre el que las empresas arman sus rutas. Las paradas inactivas no
          aparecen en la búsqueda ni pueden agregarse a rutas nuevas.
        </p>
      </div>

      <PortalStats>
        <PortalStat label="En el catálogo" value={all.length} href={BASE} />
        <PortalStat
          label="Terminales"
          value={all.filter((stop) => stop.kind === 'terminal').length}
          href={hrefWith({ kind: 'terminal', q: '', zone: '', state: '' })}
        />
        <PortalStat
          label="Sin ubicación"
          value={all.filter((stop) => stop.latitude === null).length}
          note="No salen en el mapa ni en cercanas"
          tone={all.some((stop) => stop.latitude === null) ? 'warning' : 'default'}
          href={hrefWith({ state: 'nolocation', q: '', kind: '', zone: '' })}
        />
        <PortalStat
          label="Inactivas"
          value={all.filter((stop) => !stop.active).length}
          href={hrefWith({ state: 'inactive', q: '', kind: '', zone: '' })}
        />
      </PortalStats>

      <Card>
        <CardContent className="flex flex-col gap-4 p-6">
          <CardTitle>Agregar</CardTitle>
          <ActionForm action={createStop} resetOnSuccess>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Tipo" htmlFor="kind">
                <Select id="kind" name="kind" defaultValue="terminal">
                  {STOP_KINDS.map((kind) => (
                    <option key={kind} value={kind}>
                      {STOP_KIND_LABELS[kind]}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Nombre" htmlFor="name">
                <Input
                  id="name"
                  name="name"
                  maxLength={200}
                  required
                  placeholder="Terminal La Bandera"
                />
              </Field>
              <Field label="Ciudad" htmlFor="city">
                <Input
                  id="city"
                  name="city"
                  maxLength={80}
                  minLength={2}
                  required
                  placeholder="Caracas"
                />
              </Field>
              <Field label="Estado" htmlFor="state">
                <Input
                  id="state"
                  name="state"
                  maxLength={60}
                  minLength={2}
                  required
                  placeholder="Distrito Capital"
                />
              </Field>
              <Field label="Dirección (opcional)" htmlFor="address">
                <Input id="address" name="address" maxLength={300} />
              </Field>
              <div className="grid grid-cols-2 gap-2">
                <Field label="Latitud" htmlFor="latitude" hint="Opcional, p. ej. 10.4806">
                  <Input
                    id="latitude"
                    name="latitude"
                    pattern="-?\d{1,3}(\.\d{1,7})?"
                    title="Número con punto decimal, por ejemplo 8.2533"
                    inputMode="decimal"
                  />
                </Field>
                <Field label="Longitud" htmlFor="longitude" hint="Opcional, p. ej. -66.9036">
                  <Input
                    id="longitude"
                    name="longitude"
                    pattern="-?\d{1,3}(\.\d{1,7})?"
                    title="Número con punto decimal, por ejemplo 8.2533"
                    inputMode="decimal"
                  />
                </Field>
              </div>
              <Field
                label="Zona"
                htmlFor="zoneId"
                hint="Automática: la zona cuyo radio contiene la ubicación"
              >
                <Select id="zoneId" name="zoneId" defaultValue="">
                  <option value="">Automática por ubicación</option>
                  <option value="none">Sin zona</option>
                  {zones.map((zone) => (
                    <option key={zone.id} value={zone.id}>
                      {zone.name}
                    </option>
                  ))}
                </Select>
              </Field>
            </div>
            <div>
              <SubmitButton>Agregar al catálogo</SubmitButton>
            </div>
          </ActionForm>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="flex flex-col gap-4 p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-col gap-1">
              <CardTitle>
                Catálogo · {stops.length}
                {stops.length !== all.length ? ` de ${all.length}` : ''}
              </CardTitle>
              <CardDescription>Ordenado por estado y ciudad.</CardDescription>
            </div>
            <form className="flex flex-wrap items-end gap-2" role="search">
              <Input
                name="q"
                className="w-56"
                maxLength={80}
                defaultValue={query}
                placeholder="Buscar por nombre o ciudad"
                aria-label="Buscar por nombre o ciudad"
              />
              <Select name="kind" className="w-auto" defaultValue={kind} aria-label="Tipo">
                <option value="">Todos los tipos</option>
                {STOP_KINDS.map((k) => (
                  <option key={k} value={k}>
                    {STOP_KIND_LABELS[k]}
                  </option>
                ))}
              </Select>
              <Select name="zone" className="w-auto" defaultValue={zoneId} aria-label="Zona">
                <option value="">Todas las zonas</option>
                <option value="none">Sin zona</option>
                {zones.map((zone) => (
                  <option key={zone.id} value={zone.id}>
                    {zone.name}
                  </option>
                ))}
              </Select>
              <Select name="state" className="w-auto" defaultValue={state} aria-label="Estado">
                <option value="">Cualquier estado</option>
                {(Object.keys(STATES) as (keyof typeof STATES)[]).map((k) => (
                  <option key={k} value={k}>
                    {STATES[k]}
                  </option>
                ))}
              </Select>
              <Button type="submit" variant="outline">
                Filtrar
              </Button>
            </form>
          </div>
          <ActiveFilters filters={activeFilters} clearHref={BASE} />
          {stops.length === 0 ? (
            <p className="text-sm text-muted-foreground">No hay paradas que coincidan.</p>
          ) : (
            <ul className="flex flex-col divide-y">
              {shown.map((stop) => (
                <li
                  key={stop.id}
                  className="flex flex-wrap items-center justify-between gap-3 py-3"
                >
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="font-medium">{stop.name}</p>
                      <Badge variant="outline">{STOP_KIND_LABELS[stop.kind]}</Badge>
                      {stop.active ? null : <Badge variant="secondary">Inactiva</Badge>}
                      {stop.zoneId && zoneById.get(stop.zoneId) ? (
                        <Badge variant="outline">
                          {zoneById.get(stop.zoneId)!.name} ·{' '}
                          {ZONE_STATUS_LABELS[zoneById.get(stop.zoneId)!.status]}
                        </Badge>
                      ) : (
                        <Badge variant="outline">Sin zona</Badge>
                      )}
                    </div>
                    <p className="text-sm text-muted-foreground">
                      {stop.city}, {stop.state}
                      {stop.address ? ` · ${stop.address}` : ''}
                      {stop.latitude !== null ? ` · ${stop.latitude}, ${stop.longitude}` : ''}
                    </p>
                  </div>
                  <details className="w-full text-sm">
                    <summary className="cursor-pointer text-muted-foreground hover:underline">
                      Editar datos
                    </summary>
                    <ActionForm action={editStop} hidden={{ stopId: stop.id }}>
                      <div className="grid gap-3 pt-3 sm:grid-cols-2">
                        <Field label="Tipo" htmlFor={`kind-${stop.id}`}>
                          <Select id={`kind-${stop.id}`} name="kind" defaultValue={stop.kind}>
                            {STOP_KINDS.map((k) => (
                              <option key={k} value={k}>
                                {STOP_KIND_LABELS[k]}
                              </option>
                            ))}
                          </Select>
                        </Field>
                        <Field label="Nombre" htmlFor={`name-${stop.id}`}>
                          <Input
                            id={`name-${stop.id}`}
                            name="name"
                            maxLength={200}
                            required
                            defaultValue={stop.name}
                          />
                        </Field>
                        <Field label="Ciudad" htmlFor={`city-${stop.id}`}>
                          <Input
                            id={`city-${stop.id}`}
                            name="city"
                            maxLength={80}
                            minLength={2}
                            required
                            defaultValue={stop.city}
                          />
                        </Field>
                        <Field label="Estado" htmlFor={`state-${stop.id}`}>
                          <Input
                            id={`state-${stop.id}`}
                            name="state"
                            maxLength={60}
                            minLength={2}
                            required
                            defaultValue={stop.state}
                          />
                        </Field>
                        <Field label="Dirección" htmlFor={`address-${stop.id}`}>
                          <Input
                            id={`address-${stop.id}`}
                            name="address"
                            maxLength={300}
                            defaultValue={stop.address ?? ''}
                          />
                        </Field>
                        <div className="grid grid-cols-2 gap-2">
                          <Field label="Latitud" htmlFor={`lat-${stop.id}`}>
                            <Input
                              id={`lat-${stop.id}`}
                              name="latitude"
                              inputMode="decimal"
                              pattern="-?\d{1,3}(\.\d{1,7})?"
                              defaultValue={stop.latitude ?? ''}
                            />
                          </Field>
                          <Field label="Longitud" htmlFor={`lng-${stop.id}`}>
                            <Input
                              id={`lng-${stop.id}`}
                              name="longitude"
                              inputMode="decimal"
                              pattern="-?\d{1,3}(\.\d{1,7})?"
                              defaultValue={stop.longitude ?? ''}
                            />
                          </Field>
                        </div>
                      </div>
                      <div>
                        <SubmitButton size="sm">Guardar cambios</SubmitButton>
                      </div>
                    </ActionForm>
                  </details>
                  <div className="flex flex-wrap items-center gap-2">
                    {zones.length ? (
                      <ActionForm action={setStopZone} hidden={{ stopId: stop.id }}>
                        <div className="flex gap-2">
                          <Select
                            name="zoneId"
                            aria-label={`Zona de ${stop.name}`}
                            defaultValue={stop.zoneId ?? 'none'}
                          >
                            <option value="none">Sin zona</option>
                            {zones.map((zone) => (
                              <option key={zone.id} value={zone.id}>
                                {zone.name}
                              </option>
                            ))}
                          </Select>
                          <SubmitButton size="sm" variant="outline">
                            Cambiar zona
                          </SubmitButton>
                        </div>
                      </ActionForm>
                    ) : null}
                    <ActionForm
                      action={setStopActive}
                      hidden={{ stopId: stop.id, active: String(!stop.active) }}
                    >
                      <SubmitButton
                        confirm={
                          stop.active
                            ? 'Una parada desactivada deja de aparecer en las búsquedas y en las rutas nuevas.'
                            : undefined
                        }
                        confirmTitle="¿Desactivar la parada?"
                        confirmLabel="Sí, desactivar"
                        size="sm"
                        variant="outline"
                      >
                        {stop.active ? 'Desactivar' : 'Activar'}
                      </SubmitButton>
                    </ActionForm>
                  </div>
                </li>
              ))}
            </ul>
          )}
          <Pagination
            page={page}
            pageSize={PAGE_SIZE}
            total={stops.length}
            href={(next) => hrefWith({ page: String(next) })}
          />
        </CardContent>
      </Card>
    </>
  );
}
