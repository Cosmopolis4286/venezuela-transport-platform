import type { OrganizationType } from './organizations.js';
import type { DocumentContentType } from './onboarding.js';

/**
 * Documents a company, line or terminal hands in when it registers, so the platform can check who
 * it is affiliating (ADR-204). They are reviewed one by one by the platform's reviewers.
 */
export const ORGANIZATION_DOCUMENT_KINDS = [
  'rif_certificate',
  'constitutive_act',
  'transport_permit',
  'legal_representative_id',
] as const;
export type OrganizationDocumentKind = (typeof ORGANIZATION_DOCUMENT_KINDS)[number];

export const ORGANIZATION_DOCUMENT_LABELS: Record<OrganizationDocumentKind, string> = {
  rif_certificate: 'RIF de la empresa o línea',
  constitutive_act: 'Acta constitutiva o documento de la asociación',
  transport_permit: 'Permiso o habilitación de transporte',
  legal_representative_id: 'Cédula del representante legal',
};

export const ORGANIZATION_DOCUMENT_HINTS: Record<OrganizationDocumentKind, string> = {
  rif_certificate: 'Copia vigente del RIF a nombre de quien opera la línea.',
  constitutive_act:
    'Acta constitutiva y estatutos de la empresa, cooperativa o asociación, con su registro.',
  transport_permit:
    'Permiso, habilitación o autorización para prestar el servicio (INTT, alcaldía o ente que corresponda).',
  legal_representative_id: 'Cédula de identidad de quien representa legalmente a la línea.',
};

/** What every organization must hand in before the platform approves it. */
export function requiredOrganizationDocuments(type: OrganizationType): OrganizationDocumentKind[] {
  const required: OrganizationDocumentKind[] = ['rif_certificate', 'legal_representative_id'];
  if (type === 'bus_company' || type === 'terminal') required.push('constitutive_act');
  if (type !== 'terminal' && type !== 'tourism_operator') required.push('transport_permit');
  return ORGANIZATION_DOCUMENT_KINDS.filter((kind) => required.includes(kind));
}

export const ORGANIZATION_DOCUMENT_STATUSES = ['pending', 'accepted', 'rejected'] as const;
export type OrganizationDocumentStatus = (typeof ORGANIZATION_DOCUMENT_STATUSES)[number];

export interface OrganizationDocument {
  id: string;
  kind: OrganizationDocumentKind;
  fileName: string;
  contentType: DocumentContentType;
  sizeBytes: number;
  /** `YYYY-MM-DD`; only for documents that expire (a permit), else null. */
  expiresOn: string | null;
  status: OrganizationDocumentStatus;
  rejectionReason: string | null;
  uploadedAt: string;
  reviewedAt: string | null;
  /** The file was erased by the retention policy (ADR-219); only the record remains. */
  erased: boolean;
}

/** `GET /organizations/:id/documents` and `GET /admin/organizations/:id/documents`. */
export interface OrganizationDocumentsResponse {
  required: OrganizationDocumentKind[];
  documents: OrganizationDocument[];
  /** Required kinds with no file uploaded yet. */
  missing: OrganizationDocumentKind[];
  /** Every required document is uploaded, accepted and not expired: what approval asks for. */
  complete: boolean;
}

export interface ReviewOrganizationDocumentRequest {
  decision: 'accept' | 'reject';
  /** Required when rejecting. */
  reason?: string;
}

/** Whether `documents` cover what `type` must hand in (accepted, not expired on `today`). */
export function organizationDocumentsComplete(
  type: OrganizationType,
  documents: Pick<OrganizationDocument, 'kind' | 'status' | 'expiresOn'>[],
  today: string,
): boolean {
  return requiredOrganizationDocuments(type).every((kind) =>
    documents.some(
      (document) =>
        document.kind === kind &&
        document.status === 'accepted' &&
        (document.expiresOn === null || document.expiresOn > today),
    ),
  );
}
