'use client';

import {
  SUPPORT_BODY_MAX,
  SUPPORT_CATEGORIES,
  SUPPORT_CATEGORY_LABELS,
  SUPPORT_RESPONSE_HINT,
  SUPPORT_SUBJECT_MAX,
  type SupportCategory,
} from '@vtp/shared-types';
import { useState } from 'react';
import { ActionForm, SubmitButton } from '@/components/portal/action-form';
import { Input, Select, Textarea } from '@/components/ui/input';
import { Field } from '@/components/ui/label';
import { createSupportTicket } from '@/app/(site)/portal/(general)/help/actions';

/** A hint under the message, by topic: what makes the answer faster. */
const TIPS: Partial<Record<SupportCategory, string>> = {
  booking: 'Indica el código de tu reserva y qué esperabas que pasara.',
  payment:
    'Cuéntanos con qué método pagaste, cuándo y el monto. Si tienes el número de referencia, escríbelo.',
  account: 'Dinos con qué correo o teléfono entras. Nunca escribas tu contraseña.',
  organization: 'Indica el nombre de tu empresa, línea o terminal y qué intentabas hacer.',
  app: 'Dinos en qué pantalla estabas y qué ocurrió. Si sale un mensaje de error, cópialo.',
};

/** «Nueva solicitud»: topic, subject and message, with the booking code only where it helps. */
export function SupportRequestForm({ organizationId }: { organizationId?: string }) {
  const [category, setCategory] = useState<SupportCategory>('booking');
  const [length, setLength] = useState(0);
  const asksBooking = category === 'booking' || category === 'payment';
  return (
    <ActionForm
      action={createSupportTicket}
      hidden={organizationId ? { organizationId } : undefined}
      className="flex flex-col gap-4"
    >
      <Field label="¿Sobre qué es?" htmlFor="support-category">
        <Select
          id="support-category"
          name="category"
          value={category}
          onChange={(event) => setCategory(event.target.value as SupportCategory)}
        >
          {SUPPORT_CATEGORIES.map((key) => (
            <option key={key} value={key}>
              {SUPPORT_CATEGORY_LABELS[key]}
            </option>
          ))}
        </Select>
      </Field>
      <Field label="Asunto" htmlFor="support-subject">
        <Input
          id="support-subject"
          name="subject"
          required
          minLength={3}
          maxLength={SUPPORT_SUBJECT_MAX}
          placeholder="Ej.: No me llegó el boleto"
        />
      </Field>
      {asksBooking ? (
        <Field
          label="Código de la reserva (opcional)"
          htmlFor="support-booking"
          hint="Está en tu boleto y en Mis viajes: VTP-XXXXXX."
        >
          <Input
            id="support-booking"
            name="bookingCode"
            maxLength={20}
            autoCapitalize="characters"
            autoComplete="off"
            placeholder="VTP-7K3QXA"
          />
        </Field>
      ) : null}
      <Field
        label="Cuéntanos qué pasó"
        htmlFor="support-body"
        hint={TIPS[category] ?? 'Mientras más detalles, más rápido podemos ayudarte.'}
      >
        <Textarea
          id="support-body"
          name="body"
          required
          rows={5}
          minLength={5}
          maxLength={SUPPORT_BODY_MAX}
          onChange={(event) => setLength(event.target.value.length)}
        />
        <span className="self-end text-xs text-muted-foreground" aria-hidden>
          {length}/{SUPPORT_BODY_MAX}
        </span>
      </Field>
      <p className="text-xs text-muted-foreground">{SUPPORT_RESPONSE_HINT}</p>
      <div>
        <SubmitButton>Enviar solicitud</SubmitButton>
      </div>
    </ActionForm>
  );
}
