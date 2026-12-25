import { todayInVenezuela, type PurchasesBook, type SalesBook } from '@vtp/shared-types';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { DataTable } from '@/components/ui/data-table';
import { PageTitle } from '@/components/layout/page-header';
import { ActionForm, SubmitButton } from '@/components/portal/action-form';
import { Button } from '@/components/ui/button';
import { Card, CardDescription, CardTitle, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Field } from '@/components/ui/label';
import { apiFetch } from '@/lib/server/api';
import { requirePlatformPermission } from '@/lib/server/session';
import { createPurchase, deletePurchase } from '../actions';
import { LoadingBlock } from '@/components/ui/loading-block';

export const metadata: Metadata = { title: 'Libros fiscales' };

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;

export default function BooksPage({ searchParams }: PageProps<'/admin/fiscal/books'>) {
  return (
    <Suspense fallback={<LoadingBlock />}>
      <Books searchParams={searchParams} />
    </Suspense>
  );
}

async function Books({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requirePlatformPermission('finance.manage');
  const query = await searchParams;
  const today = todayInVenezuela();
  const month =
    typeof query.month === 'string' && MONTH.test(query.month) ? query.month : today.slice(0, 7);
  const [sales, purchases] = await Promise.all([
    apiFetch<SalesBook>(`/admin/fiscal/books/sales?month=${month}`),
    apiFetch<PurchasesBook>(`/admin/fiscal/books/purchases?month=${month}`),
  ]);

  return (
    <>
      <div className="flex flex-col gap-2">
        <Link href="/admin/fiscal" className="text-sm text-muted-foreground hover:underline">
          ← Facturación
        </Link>
        <PageTitle>Libros de ventas y compras</PageTitle>
        <p className="text-sm text-muted-foreground">
          Montos en bolívares. El libro de ventas lista los documentos emitidos en el mes; las notas
          de crédito restan y los anulados quedan con monto cero. Descarga el CSV para tu contador y
          la declaración de IVA.
        </p>
      </div>
      <Card>
        <CardContent className="flex flex-col gap-4 p-6">
          <form className="flex flex-wrap items-end gap-3">
            <label className="flex flex-col gap-1 text-sm">
              Mes
              <Input type="month" name="month" defaultValue={month} />
            </label>
            <Button type="submit" variant="outline">
              Ver
            </Button>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="flex flex-col gap-4 p-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex flex-col gap-1">
              <CardTitle>Libro de ventas · {month}</CardTitle>
              <CardDescription>
                Total Bs {sales.summary.total} · Base Bs {sales.summary.base} · IVA Bs{' '}
                {sales.summary.vat} · No gravado Bs {sales.summary.notTaxed}
              </CardDescription>
            </div>
            <Button asChild size="sm" variant="outline">
              <a href={`/admin/fiscal/books/export?kind=sales&month=${month}`}>Descargar CSV</a>
            </Button>
          </div>
          {sales.rows.length === 0 ? (
            <p className="text-sm text-muted-foreground">No hay documentos emitidos este mes.</p>
          ) : (
            <DataTable
              caption="Libro de ventas"
              rows={sales.rows}
              rowKey={(row) => `${row.documentType}-${row.number}`}
              columns={[
                { key: 'date', header: 'Fecha', cell: (row) => row.date },
                {
                  key: 'type',
                  header: 'Tipo',
                  cell: (row) =>
                    `${row.documentType}${row.affectedInvoice ? ` (fac. ${row.affectedInvoice})` : ''}`,
                },
                { key: 'number', header: 'N.º', primary: true, cell: (row) => row.number },
                {
                  key: 'control',
                  header: 'Control',
                  hideBelow: 'md',
                  cell: (row) => row.controlNumber,
                },
                {
                  key: 'buyer',
                  header: 'Comprador',
                  cell: (row) => `${row.buyerName} · ${row.buyerId}`,
                },
                { key: 'total', header: 'Total', align: 'right', cell: (row) => row.total },
                {
                  key: 'base',
                  header: 'Base',
                  align: 'right',
                  hideBelow: 'sm',
                  cell: (row) => row.base,
                },
                {
                  key: 'vat',
                  header: 'IVA',
                  align: 'right',
                  hideBelow: 'sm',
                  cell: (row) => row.vat,
                },
              ]}
            />
          )}
        </CardContent>
      </Card>

      <Card>
        <CardContent className="flex flex-col gap-4 p-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex flex-col gap-1">
              <CardTitle>Libro de compras · {month}</CardTitle>
              <CardDescription>
                Total Bs {purchases.summary.total} · Base Bs {purchases.summary.base} · IVA Bs{' '}
                {purchases.summary.vat} · Exento Bs {purchases.summary.notTaxed}
              </CardDescription>
            </div>
            <Button asChild size="sm" variant="outline">
              <a href={`/admin/fiscal/books/export?kind=purchases&month=${month}`}>Descargar CSV</a>
            </Button>
          </div>
          {purchases.rows.length === 0 ? (
            <p className="text-sm text-muted-foreground">No hay compras registradas este mes.</p>
          ) : (
            <DataTable
              caption="Libro de compras"
              rows={purchases.rows}
              rowKey={(row) => row.id}
              columns={[
                { key: 'date', header: 'Fecha', cell: (row) => row.date },
                {
                  key: 'supplier',
                  header: 'Proveedor',
                  primary: true,
                  cell: (row) => `${row.supplierName} · ${row.supplierRif}`,
                },
                {
                  key: 'invoice',
                  header: 'N.º / Control',
                  cell: (row) => `${row.invoiceNumber} / ${row.controlNumber}`,
                },
                { key: 'total', header: 'Total', align: 'right', cell: (row) => row.total },
                {
                  key: 'base',
                  header: 'Base',
                  align: 'right',
                  hideBelow: 'sm',
                  cell: (row) => row.base,
                },
                {
                  key: 'vat',
                  header: 'IVA',
                  align: 'right',
                  hideBelow: 'sm',
                  cell: (row) => row.vat,
                },
                {
                  key: 'actions',
                  header: <span className="sr-only">Acciones</span>,
                  cell: (row) => (
                    <ActionForm action={deletePurchase} hidden={{ purchaseId: row.id }}>
                      <SubmitButton
                        confirm="Se borra esta compra del libro de compras."
                        confirmTitle="¿Borrar esta compra?"
                        confirmLabel="Sí, borrar"
                        size="sm"
                        variant="ghost"
                      >
                        Borrar
                      </SubmitButton>
                    </ActionForm>
                  ),
                },
              ]}
            />
          )}
          <details className="text-sm">
            <summary className="cursor-pointer font-medium">
              Registrar una factura de compra
            </summary>
            <ActionForm action={createPurchase} resetOnSuccess className="mt-3">
              <div className="grid gap-3 sm:grid-cols-3">
                <Field label="Fecha" htmlFor="date">
                  <Input
                    id="date"
                    name="date"
                    type="date"
                    defaultValue={today}
                    max={today}
                    required
                  />
                </Field>
                <Field label="RIF del proveedor" htmlFor="supplierRif">
                  <Input
                    id="supplierRif"
                    name="supplierRif"
                    maxLength={20}
                    minLength={5}
                    placeholder="J-12345678-9"
                    required
                  />
                </Field>
                <Field label="Proveedor" htmlFor="supplierName">
                  <Input
                    id="supplierName"
                    name="supplierName"
                    maxLength={200}
                    minLength={2}
                    required
                  />
                </Field>
                <Field label="N.º de factura" htmlFor="invoiceNumber">
                  <Input
                    id="invoiceNumber"
                    name="invoiceNumber"
                    maxLength={40}
                    minLength={1}
                    required
                  />
                </Field>
                <Field label="N.º de control" htmlFor="controlNumber">
                  <Input
                    id="controlNumber"
                    name="controlNumber"
                    maxLength={40}
                    minLength={1}
                    required
                  />
                </Field>
                <Field label="Base imponible (Bs)" htmlFor="base">
                  <Input id="base" name="base" inputMode="decimal" defaultValue="0.00" />
                </Field>
                <Field label="Exento (Bs)" htmlFor="exempt">
                  <Input id="exempt" name="exempt" inputMode="decimal" defaultValue="0.00" />
                </Field>
                <Field label="Alícuota IVA (%)" htmlFor="vatRate">
                  <Input id="vatRate" name="vatRate" inputMode="decimal" defaultValue="16.00" />
                </Field>
                <Field label="IVA (Bs)" htmlFor="vat">
                  <Input id="vat" name="vat" inputMode="decimal" defaultValue="0.00" />
                </Field>
              </div>
              <div>
                <SubmitButton>Registrar compra</SubmitButton>
              </div>
            </ActionForm>
          </details>
        </CardContent>
      </Card>
    </>
  );
}
