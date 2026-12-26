'use server';

import { refresh } from 'next/cache';
import type { CreateGoalRequest, UpdateGoalRequest } from '@vtp/shared-types';
import type { FormState } from '@/lib/form-state';
import { apiRequest } from '@/lib/server/api';
import { failure, text } from '@/lib/server/form-actions';

const MESSAGES = {
  VALIDATION_FAILED:
    'Revisa los datos: el título necesita al menos 3 letras y la meta un número mayor que cero (con la moneda si es dinero).',
};

/** A goal measured by the system from the platform metrics (ADR-304). */
export async function createFigureGoal(_: FormState, form: FormData): Promise<FormState> {
  const metric = text(form, 'metric');
  const body = {
    kind: 'metric',
    title: text(form, 'title'),
    metric,
    period: text(form, 'period'),
    target: text(form, 'target').replace(',', '.'),
    ...(text(form, 'currency') ? { currency: text(form, 'currency') } : {}),
    ...(text(form, 'note') ? { note: text(form, 'note') } : {}),
  } as CreateGoalRequest;
  try {
    await apiRequest('/admin/goals', { method: 'POST', body });
  } catch (error) {
    return failure(error, MESSAGES);
  }
  refresh();
  return { success: 'Meta creada. Su avance se calcula solo.' };
}

/** A strategic milestone somebody marks by hand (ADR-304). */
export async function createMilestone(_: FormState, form: FormData): Promise<FormState> {
  const body = {
    kind: 'milestone',
    title: text(form, 'title'),
    ...(text(form, 'dueOn') ? { dueOn: text(form, 'dueOn') } : {}),
    ...(text(form, 'note') ? { note: text(form, 'note') } : {}),
  } as CreateGoalRequest;
  try {
    await apiRequest('/admin/goals', { method: 'POST', body });
  } catch (error) {
    return failure(error, MESSAGES);
  }
  refresh();
  return { success: 'Hito creado.' };
}

async function patch(form: FormData, body: UpdateGoalRequest, success: string): Promise<FormState> {
  try {
    await apiRequest(`/admin/goals/${encodeURIComponent(text(form, 'goalId'))}`, {
      method: 'PATCH',
      body,
    });
  } catch (error) {
    return failure(error, MESSAGES);
  }
  refresh();
  return { success };
}

export async function changeMilestoneStatus(_: FormState, form: FormData): Promise<FormState> {
  return patch(
    form,
    { status: text(form, 'status') as UpdateGoalRequest['status'] },
    'Estado actualizado.',
  );
}

export async function changeGoalTarget(_: FormState, form: FormData): Promise<FormState> {
  return patch(form, { target: text(form, 'target').replace(',', '.') }, 'Meta actualizada.');
}

export async function removeGoal(_: FormState, form: FormData): Promise<FormState> {
  try {
    await apiRequest(`/admin/goals/${encodeURIComponent(text(form, 'goalId'))}`, {
      method: 'DELETE',
    });
  } catch (error) {
    return failure(error);
  }
  refresh();
  return { success: 'Meta borrada.' };
}
