'use server';

import {
  ORGANIZATION_ROLE_LABELS,
  STAFF_QR_PREFIX,
  VEHICLE_QR_PREFIX,
  type StaffCredentialResult,
  type StaffCredentialVerification,
  type VehicleQrResult,
  type VehicleVerification,
} from '@vtp/shared-types';
import type { FormState } from '@/lib/form-state';
import { apiRequest } from '@/lib/server/api';
import { failure } from '@/lib/server/form-actions';

const STAFF_RESULTS: Record<StaffCredentialResult, string> = {
  valid: 'VÁLIDA',
  expired: 'VENCIDA',
  revoked: 'REVOCADA',
  inactive: 'INACTIVA (ya no trabaja allí o la empresa no está activa)',
};

const VEHICLE_RESULTS: Record<VehicleQrResult, string> = {
  valid: 'VÁLIDO',
  documents_expired: 'CON DOCUMENTOS VENCIDOS',
  inactive: 'INACTIVO',
  revoked: 'CALCOMANÍA REEMPLAZADA (esta ya no vale)',
};

const DOCUMENTS = {
  registration: 'Registro',
  insurance: 'Seguro (RCV)',
  transport_permit: 'Permiso de transporte',
  boat_registration: 'Matrícula de la embarcación',
  boat_navigability: 'Certificado de navegabilidad',
} as const;

const DOCUMENT_STATUS = { valid: 'vigente', expiring: 'por vencer', expired: 'VENCIDO' } as const;

/**
 * Reads a staff or vehicle QR as platform staff (ADR-092): the code tells which one it is by its
 * prefix. Both reads are audited by the API.
 */
export async function scanQr(_: FormState, form: FormData): Promise<FormState> {
  const qr = String(form.get('qr') ?? '').trim();
  try {
    if (qr.startsWith(STAFF_QR_PREFIX)) {
      const r = await apiRequest<StaffCredentialVerification>('/admin/credentials/staff/verify', {
        method: 'POST',
        body: { qr },
      });
      const lines = [
        `Credencial de personal: ${STAFF_RESULTS[r.result]}`,
        `${r.fullName} · ${ORGANIZATION_ROLE_LABELS[r.role]} · ${r.organizationName}`,
        r.hasApprovedPhoto
          ? 'Tiene foto aprobada: compárala con la persona.'
          : 'No tiene foto aprobada: pide su documento.',
        `Vence: ${r.expiresAt.slice(0, 10)}`,
      ];
      return r.result === 'valid' ? { success: lines.join('\n') } : { error: lines.join('\n') };
    }
    if (qr.startsWith(VEHICLE_QR_PREFIX)) {
      const r = await apiRequest<VehicleVerification>('/admin/credentials/vehicles/verify', {
        method: 'POST',
        body: { qr },
      });
      const lines = [
        `Vehículo: ${VEHICLE_RESULTS[r.result]}`,
        `${r.plate}${r.label ? ` (${r.label})` : ''} · ${r.organizationName}`,
        ...r.documents.map(
          (d) => `${DOCUMENTS[d.kind]}: ${DOCUMENT_STATUS[d.status]} (hasta ${d.expiresOn})`,
        ),
        ...r.assignments.map(
          (a) =>
            `Viaje: ${a.routeName}, ${a.departsAt.slice(0, 16).replace('T', ' ')}${a.driverName ? ` · ${a.driverName}` : ''}`,
        ),
        r.lastInspection
          ? `Última inspección: ${r.lastInspection.outcome} (${r.lastInspection.createdAt.slice(0, 10)})`
          : 'Sin inspecciones registradas.',
      ];
      return r.result === 'valid' ? { success: lines.join('\n') } : { error: lines.join('\n') };
    }
    return {
      error: 'Ese código no es de VTP: debe empezar por VTPS1. (personal) o VTPV1. (vehículo).',
    };
  } catch (error) {
    return failure(error, {
      NOT_FOUND: 'Código no reconocido: no existe o ya no está vigente.',
      VALIDATION_FAILED: 'El código no tiene el formato esperado.',
    });
  }
}
