import {
  DOCUMENT_EXCEPTION_CEILING_DAYS,
  DOCUMENT_KIND_LABELS,
  EXCEPTIONABLE_DOCUMENT_KINDS,
  type DocumentExceptionRule,
} from '@vtp/shared-types';
import type { Metadata } from 'next';
import Link from 'next/link';
import { PageTitle } from '@/components/layout/page-header';
import { ActionForm, SubmitButton } from '@/components/portal/action-form';
import { Card, CardDescription, CardTitle, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { apiFetch } from '@/lib/server/api';
import { requirePlatformPermission } from '@/lib/server/session';
import { saveDocumentExceptionRules } from './actions';

export const metadata: Metadata = { title: 'Excepciones de documentos' };

/**
 * Which required documents the platform lets staff waive for a limited time (ADR-072). The
 * identity document and the driver's licence can never be waived. Off by default.
 */
export default async function DocumentExceptionsPage() {
  await requirePlatformPermission('kyc.configure');
  const rules = await apiFetch<DocumentExceptionRule[]>('/admin/document-exception-rules');
  const byKind = new Map(rules.map((rule) => [rule.kind, rule.maxDays]));
  return (
    <>
      <div className="flex flex-col gap-2">
        <Link href="/admin" className="text-sm text-muted-foreground hover:underline">
          ← Administración
        </Link>
        <PageTitle>Excepciones de documentos</PageTitle>
        <p className="text-sm text-muted-foreground">
          Decide qué documentos obligatorios el equipo puede dispensar por un tiempo limitado a un
          conductor que lo tiene en trámite. La cédula y la licencia nunca se dispensan. Cada
          excepción la pide el equipo con un motivo, el conductor la confirma en su app, vence sola
          y no se prorroga: al terminar sin el documento, el conductor deja de recibir viajes y, si
          era la póliza RCV, su vehículo también.
        </p>
        <p className="text-sm font-medium">
          Antes de activar la póliza RCV, lee la cláusula de responsabilidad en las condiciones para
          conductores independientes y consúltalo con tu abogado y tu aseguradora: un conductor sin
          póliza deja a un pasajero lesionado sin cobertura.
        </p>
      </div>
      <Card>
        <CardContent className="flex flex-col gap-4 p-6">
          <div className="flex flex-col gap-1">
            <CardTitle>Reglas</CardTitle>
            <CardDescription>
              Sin ninguna marcada, todos los documentos son obligatorios (lo más seguro). Máximo
              absoluto: {DOCUMENT_EXCEPTION_CEILING_DAYS} días.
            </CardDescription>
          </div>
          <ActionForm action={saveDocumentExceptionRules}>
            <div className="flex flex-col divide-y">
              {EXCEPTIONABLE_DOCUMENT_KINDS.map((kind) => (
                <div key={kind} className="flex flex-wrap items-center gap-4 py-3 text-sm">
                  <label className="flex min-w-64 items-center gap-2">
                    <input
                      type="checkbox"
                      name={`enabled:${kind}`}
                      defaultChecked={byKind.has(kind)}
                    />
                    {DOCUMENT_KIND_LABELS[kind]}
                  </label>
                  <label className="flex items-center gap-2">
                    Hasta
                    <Input
                      name={`days:${kind}`}
                      type="number"
                      min={1}
                      max={DOCUMENT_EXCEPTION_CEILING_DAYS}
                      defaultValue={byKind.get(kind) ?? 30}
                      className="w-24"
                    />
                    días
                  </label>
                </div>
              ))}
            </div>
            <SubmitButton
              confirm="Cambia qué documentos puede dispensar el equipo y por cuántos días. Sin ninguna marcada, todos son obligatorios. Las excepciones ya dadas no cambian."
              confirmTitle="¿Guardar las reglas de excepciones?"
              confirmLabel="Sí, guardar"
            >
              Guardar reglas
            </SubmitButton>
          </ActionForm>
        </CardContent>
      </Card>
    </>
  );
}
