'use server';

import { refresh } from 'next/cache';
import { apiRequest } from '@/lib/server/api';

export async function uploadOrganizationBrandLogo(form: FormData): Promise<void> {
  const organizationId = String(form.get('organizationId') ?? '');
  const file = form.get('file');
  if (!organizationId || !(file instanceof File) || file.size === 0) return;
  const body = new FormData();
  body.set('file', file);
  await apiRequest(`/organizations/${encodeURIComponent(organizationId)}/brand-logo`, {
    method: 'PUT',
    body,
  });
  refresh();
}

export async function removeOrganizationBrandLogo(form: FormData): Promise<void> {
  const organizationId = String(form.get('organizationId') ?? '');
  if (!organizationId) return;
  await apiRequest(`/organizations/${encodeURIComponent(organizationId)}/brand-logo`, {
    method: 'DELETE',
  });
  refresh();
}
