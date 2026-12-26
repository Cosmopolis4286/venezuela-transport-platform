import {
  BCV_RATE_SOURCE_LABELS,
  TAXPAYER_TYPE_LABELS,
  TAXPAYER_TYPES,
  todayInVenezuela,
  type BcvRate,
  type FiscalSettings,
} from '@vtp/shared-types';
import type { Metadata } from 'next';
import Link from 'next/link';
import { DataTable } from '@/components/ui/data-table';
import { PageTitle } from '@/components/layout/page-header';
import { ActionForm, SubmitButton } from '@/components/portal/action-form';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardDescription, CardTitle, CardContent } from '@/components/ui/card';
import { Input, Select } from '@/components/ui/input';
import { Field } from '@/components/ui/label';
import { apiFetch } from '@/lib/server/api';
import { requirePlatformPermission } from '@/lib/server/session';
import {
  replaceBcvRate,
  saveBcvRate,
  saveFiscalSettings,
  syncBcvRate,
  syncBrlRate,
} from './actions';
import { OfficialRate } from '@/components/portal/official-rate';
import { formatDateTime } from '@/lib/labels';

export const metadata: Metadata = { title: 'Facturación' };

/** The job runs every 8 hours at most; past this, a fetched rate is out of date. */
const STALE_AFTER_HOURS = 9;

const hoursAgo = (iso: string) => (Date.now() - Date.parse(iso)) / 3_600_000;

export default async function FiscalPage() {
  await requirePlatformPermission('finance.manage');
  const [settings, rates] = await Promise.all([
    apiFetch<FiscalSettings>('/admin/fiscal/settings'),
    apiFetch<BcvRate[]>('/admin/fiscal/bcv-rates'),
  ]);

  // The job runs at least every 8 hours (ADR-048); a rate untouched for longer means it is not.
  // A rate typed by staff is not refreshed by the job, so only fetched ones count.
  const latest = rates
    .filter((rate) => rate.source !== 'manual')
    .map((r) => r.updatedAt)
    .sort()
    .at(-1);
  const hoursSince = latest ? hoursAgo(latest) : Infinity;
  const stale = hoursSince > STALE_AFTER_HOURS;

  return (
    <>
      <div className="flex flex-col gap-2">
        <Link href="/admin" className="text-sm text-muted-foreground hover:underline">
          ← Administración
        </Link>
        <PageTitle>Facturación</PageTitle>
        <p className="text-sm text-muted-foreground">
          La plataforma factura solo su tarifa por servicio (el IVA va incluido); el pasaje lo
          factura cada empresa. Cada pago crea un borrador de factura. Se emite en el portal del
          SENIAT y aquí se anotan su número y número de control. Los montos se pasan a bolívares con
          la tasa BCV del día de emisión. Tu contador debe validar la tasa de IVA y el formato de
          los libros.
        </p>
        <div className="flex flex-wrap gap-2">
          <Button asChild size="sm">
            <Link href="/admin/fiscal/invoices">Facturas por emitir</Link>
          </Button>
          <Button asChild size="sm" variant="outline">
            <Link href="/admin/fiscal/books">Libros de ventas y compras</Link>
          </Button>
        </div>
      </div>

      <Card>
        <CardContent className="flex flex-col gap-4 p-6">
          <div className="flex flex-col gap-1">
            <CardTitle>Datos fiscales del emisor</CardTitle>
            <CardDescription>
              Los que aparecen en tu RIF (firma personal o empresa).{' '}
              {settings.issuer === 'draft' ? (
                <Badge variant="secondary">Modo borrador: se emite en el portal del SENIAT</Badge>
              ) : (
                <Badge variant="success">Imprenta digital autorizada</Badge>
              )}
            </CardDescription>
          </div>
          {settings.complete ? null : (
            <Alert variant="destructive">
              Completa la razón social, el RIF y el domicilio fiscal para poder emitir.
            </Alert>
          )}
          <ActionForm action={saveFiscalSettings}>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Razón social o nombre" htmlFor="legalName">
                <Input
                  id="legalName"
                  name="legalName"
                  maxLength={200}
                  minLength={2}
                  defaultValue={settings.legalName}
                  required
                />
              </Field>
              <Field label="RIF" htmlFor="rif">
                <Input
                  id="rif"
                  name="rif"
                  maxLength={20}
                  defaultValue={settings.rif}
                  placeholder="V-12345678-9"
                  required
                />
              </Field>
            </div>
            <Field label="Domicilio fiscal" htmlFor="fiscalAddress">
              <Input
                id="fiscalAddress"
                name="fiscalAddress"
                maxLength={300}
                defaultValue={settings.fiscalAddress}
                required
              />
            </Field>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Tipo de contribuyente" htmlFor="taxpayerType">
                <Select id="taxpayerType" name="taxpayerType" defaultValue={settings.taxpayerType}>
                  {TAXPAYER_TYPES.map((type) => (
                    <option key={type} value={type}>
                      {TAXPAYER_TYPE_LABELS[type]}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="IVA incluido en la tarifa (%)" htmlFor="vatRate">
                <Input
                  id="vatRate"
                  name="vatRate"
                  inputMode="decimal"
                  defaultValue={settings.vatRate}
                  required
                />
              </Field>
            </div>
            <p className="text-sm text-muted-foreground">
              Un contribuyente formal no cobra IVA: sus ventas se registran como no gravadas.
            </p>
            <div>
              <SubmitButton
                confirm="Estos datos (razón social, RIF, domicilio, régimen) salen en las facturas que se emitan desde ahora. Las ya emitidas no cambian."
                confirmTitle="¿Guardar los datos fiscales?"
                confirmLabel="Sí, guardar"
              >
                Guardar datos fiscales
              </SubmitButton>
            </div>
          </ActionForm>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="flex flex-col gap-4 p-6">
          <div className="flex flex-col gap-1">
            <CardTitle>Tasa oficial BCV</CardTitle>
            <CardDescription>
              Bolívares por dólar. La API la busca sola al menos 3 veces al día (cada 6 horas por
              defecto; si falla, reintenta a los 15 minutos) en bcv.org.ve, o en DolarApi si la
              página del BCV falla, y con ella se cobra en bolívares y se facturan los cargos (del
              día de emisión o, si falta, del último día anterior con tasa). Si ninguna fuente
              responde, escríbela aquí: sirve solo hasta que el BCV publique, porque la oficial
              siempre reemplaza a la escrita a mano. «Reemplazar la escrita a mano» confirma una
              tasa oficial que salta más de 15 % de la anterior. Debajo de la tasa se muestra
              también la de los reales (PIX), que la API trae sola del Banco Central do Brasil
              (PTAX), o de Frankfurter si falla; el botón «Actualizar la tasa del real» la busca ya.
            </CardDescription>
          </div>
          <OfficialRate />
          {stale ? (
            <Alert variant="destructive">
              {latest
                ? `La API no actualiza la tasa desde hace ${Math.floor(hoursSince)} horas`
                : 'La API todavía no ha traído ninguna tasa'}
              : debería hacerlo al menos cada 8. Revisa que la API esté encendida y pulsa
              «Actualizar ahora»: si falla, el aviso dice por qué falló cada fuente.
            </Alert>
          ) : null}
          <div className="flex flex-wrap gap-3">
            <ActionForm action={syncBcvRate}>
              <div>
                <SubmitButton variant="outline">Actualizar ahora desde el BCV</SubmitButton>
              </div>
            </ActionForm>
            <ActionForm action={replaceBcvRate}>
              <div>
                <SubmitButton
                  variant="outline"
                  confirm="La tasa oficial del BCV sustituye a la escrita a mano y con ella se cobra en bolívares y se facturan los cargos."
                  confirmTitle="¿Reemplazar la tasa escrita a mano?"
                  confirmLabel="Sí, reemplazar"
                >
                  Reemplazar la escrita a mano
                </SubmitButton>
              </div>
            </ActionForm>
            <ActionForm action={syncBrlRate}>
              <div>
                <SubmitButton variant="outline">Actualizar la tasa del real (PIX)</SubmitButton>
              </div>
            </ActionForm>
          </div>
          <ActionForm action={saveBcvRate} className="sm:flex-row sm:items-end">
            <Field label="Fecha" htmlFor="date">
              <Input
                id="date"
                name="date"
                type="date"
                defaultValue={todayInVenezuela()}
                max={todayInVenezuela()}
                required
              />
            </Field>
            <Field label="Bs por USD" htmlFor="unitsPerUsd">
              <Input id="unitsPerUsd" name="unitsPerUsd" inputMode="decimal" required />
            </Field>
            <div>
              <SubmitButton>Guardar tasa</SubmitButton>
            </div>
          </ActionForm>
          {rates.length === 0 ? (
            <p className="text-sm text-muted-foreground">Todavía no hay tasas registradas.</p>
          ) : (
            <DataTable
              caption="Tasas del BCV"
              rows={rates.slice(0, 15)}
              rowKey={(rate) => rate.date}
              columns={[
                { key: 'date', header: 'Fecha', primary: true, cell: (rate) => rate.date },
                {
                  key: 'rate',
                  header: 'Bs por USD',
                  align: 'right',
                  cell: (rate) => rate.unitsPerUsd,
                },
                {
                  key: 'source',
                  header: 'Fuente',
                  cell: (rate) => (
                    <span className="text-muted-foreground">
                      {BCV_RATE_SOURCE_LABELS[rate.source]} · {formatDateTime(rate.updatedAt)}
                    </span>
                  ),
                },
              ]}
            />
          )}
        </CardContent>
      </Card>
    </>
  );
}
