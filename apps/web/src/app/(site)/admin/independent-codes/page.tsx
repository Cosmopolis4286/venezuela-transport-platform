import { ACCESS_CODE_STATUS_LABELS, type IndependentAccessCode } from '@vtp/shared-types';
import type { Metadata } from 'next';
import Link from 'next/link';
import { PageTitle } from '@/components/layout/page-header';
import { ActionForm, SubmitButton } from '@/components/portal/action-form';
import { Card, CardDescription, CardTitle, CardContent } from '@/components/ui/card';
import { Input, Select } from '@/components/ui/input';
import { Field } from '@/components/ui/label';
import { formatDate } from '@/lib/labels';
import { apiFetch } from '@/lib/server/api';
import { requirePlatformPermission } from '@/lib/server/session';
import { createIndependentCode, revokeIndependentCode } from './actions';

export const metadata: Metadata = { title: 'Conductores sin correo' };

/**
 * Alta asistida (ADR-065): the independent driver who has no e-mail comes in person, staff
 * make the account with a one-use code, and the driver fills in the usual application on their
 * own phone with the staff member beside them. A reviewer approves it like any other.
 */
export default async function IndependentCodesPage() {
  await requirePlatformPermission('applications.review');
  const codes = await apiFetch<IndependentAccessCode[]>('/admin/independent-access-codes');
  return (
    <>
      <div className="flex flex-col gap-2">
        <Link href="/admin" className="text-sm text-muted-foreground hover:underline">
          ← Administración
        </Link>
        <PageTitle>Conductores sin correo</PageTitle>
        <p className="text-sm text-muted-foreground">
          Para un taxista o mototaxista independiente que no usa correo. Que venga en persona con
          sus documentos originales: comprueba que la cédula es de quien está delante, genera su
          código y dáselo. Él lo escribe una vez en la app VTP Transportistas («Tengo un código de
          acceso»), acepta las condiciones y llena su solicitud con tu ayuda. Después la revisa el
          equipo como cualquier otra. Con una cédula o una placa no puede haber dos solicitudes
          abiertas.
        </p>
      </div>
      <Card>
        <CardContent className="flex flex-col gap-4 p-6">
          <div className="flex flex-col gap-1">
            <CardTitle>Nuevo conductor</CardTitle>
            <CardDescription>El código se muestra una sola vez y vence en 7 días.</CardDescription>
          </div>
          <ActionForm action={createIndependentCode} resetOnSuccess>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Nombre" htmlFor="firstName">
                <Input id="firstName" name="firstName" required maxLength={80} />
              </Field>
              <Field label="Apellido" htmlFor="lastName">
                <Input id="lastName" name="lastName" required maxLength={80} />
              </Field>
              <Field label="Tipo de cédula" htmlFor="documentType">
                <Select id="documentType" name="documentType" defaultValue="V">
                  <option value="V">V · venezolano</option>
                  <option value="E">E · extranjero</option>
                  <option value="P">P · pasaporte</option>
                </Select>
              </Field>
              <Field label="Número de cédula" htmlFor="documentNumber">
                <Input
                  id="documentNumber"
                  name="documentNumber"
                  maxLength={20}
                  minLength={4}
                  required
                  inputMode="numeric"
                />
              </Field>
              <Field label="Vehículo" htmlFor="mode">
                <Select id="mode" name="mode" defaultValue="car">
                  <option value="car">Carro (taxi)</option>
                  <option value="motorcycle">Moto (mototaxi)</option>
                </Select>
              </Field>
            </div>
            <SubmitButton
              confirm="Comprueba que la cédula es de quien está delante y que vio los documentos originales. El código se muestra una sola vez."
              confirmTitle="¿Generar el código?"
              confirmLabel="Sí, generar"
            >
              Generar código
            </SubmitButton>
          </ActionForm>
        </CardContent>
      </Card>
      {codes.length > 0 ? (
        <Card>
          <CardContent className="flex flex-col gap-4 p-6">
            <CardTitle>Códigos recientes</CardTitle>
            <ul className="flex flex-col divide-y">
              {codes.map((code) => (
                <li
                  key={code.id}
                  className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm"
                >
                  <span>
                    {code.firstName} {code.lastName} · {code.mode === 'car' ? 'Taxi' : 'Moto'} ·{' '}
                    {ACCESS_CODE_STATUS_LABELS[code.status]} · vence {formatDate(code.expiresAt)}
                  </span>
                  {code.status === 'pending' ? (
                    <ActionForm action={revokeIndependentCode} hidden={{ codeId: code.id }}>
                      <SubmitButton
                        confirm="El código deja de servir y quien lo recibió ya no podrá registrarse con él."
                        confirmTitle="¿Anular el código?"
                        confirmLabel="Sí, anular"
                        size="sm"
                        variant="ghost"
                      >
                        Anular
                      </SubmitButton>
                    </ActionForm>
                  ) : null}
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      ) : null}
    </>
  );
}
