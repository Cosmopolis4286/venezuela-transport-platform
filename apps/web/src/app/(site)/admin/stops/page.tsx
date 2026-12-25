import {
  STOP_KIND_LABELS,
  STOP_KINDS,
  ZONE_STATUS_LABELS,
  type OperatingZone,
  type Stop,
} from '@vtp/shared-types';
import Link from 'next/link';
import { PageTitle } from '@/components/layout/page-header';
import { ActionForm, SubmitButton } from '@/components/portal/action-form';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardDescription, CardTitle, CardContent } from '@/components/ui/card';
import { Input, Select } from '@/components/ui/input';
import { Field } from '@/components/ui/label';
import { apiFetch } from '@/lib/server/api';
import { requirePlatformPermission } from '@/lib/server/session';
import { createStop, setStopActive, setStopZone } from '../actions';

export default async function StopsPage({ searchParams }: PageProps<'/admin/stops'>) {
  await requirePlatformPermission('network.manage');
  const { q } = await searchParams;
  const query = typeof q === 'string' ? q : '';
  const [stops, zones] = await Promise.all([
    apiFetch<Stop[]>(`/admin/stops${query ? `?q=${encodeURIComponent(query)}` : ''}`),
    apiFetch<OperatingZone[]>('/admin/zones'),
  ]);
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
              <CardTitle>Catálogo · {stops.length}</CardTitle>
              <CardDescription>Ordenado por estado y ciudad.</CardDescription>
            </div>
            <form className="flex gap-2" role="search">
              <Input
                name="q"
                maxLength={80}
                defaultValue={query}
                placeholder="Buscar por nombre o ciudad"
              />
              <Button type="submit" variant="outline">
                Buscar
              </Button>
            </form>
          </div>
          {stops.length === 0 ? (
            <p className="text-sm text-muted-foreground">No hay paradas que coincidan.</p>
          ) : (
            <ul className="flex flex-col divide-y">
              {stops.map((stop) => (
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
        </CardContent>
      </Card>
    </>
  );
}
