import {
  PROPOSAL_LIMITS,
  PROPOSAL_SETTLEMENT_FREQUENCIES,
  PROPOSAL_SETTLEMENT_LABELS,
  type ProposalInput,
} from '@vtp/shared-types';
import { ActionForm, SubmitButton } from '@/components/portal/action-form';
import { Input, Select, Textarea } from '@/components/ui/input';
import { Field } from '@/components/ui/label';
import type { FormState } from '@/lib/form-state';

/** What a new proposal starts with: the pilot terms of the agreement draft. */
export const EMPTY_PROPOSAL: ProposalInput = {
  title: '',
  vtpName: '',
  vtpRif: '',
  vtpAddress: '',
  companyName: '',
  companyRif: '',
  companyAddress: '',
  representativeName: '',
  representativeId: '',
  routes: '',
  startDate: null,
  durationDays: 60,
  pilotCommissionPercent: '',
  afterCommissionPercent: '',
  settlementFrequency: 'weekly',
  supportChannel: '',
  supportHours: '',
  noticeDays: 7,
  refundPolicy: 'la estándar de la plataforma',
  mayNameCompany: false,
  jurisdiction: '',
  city: '',
};

/** The data of one company; what is left blank prints as a line to fill in by hand. */
export function ProposalForm({
  action,
  value,
  hidden,
  submitLabel,
}: {
  action: (state: FormState, form: FormData) => Promise<FormState>;
  value: ProposalInput;
  hidden?: Record<string, string>;
  submitLabel: string;
}) {
  const text = PROPOSAL_LIMITS.textLength;
  return (
    <ActionForm action={action} hidden={hidden} className="gap-6">
      <fieldset className="grid gap-3 sm:grid-cols-2">
        <legend className="mb-2 font-medium">La empresa</legend>
        <Field
          label="Nombre interno (no se imprime)"
          htmlFor="title"
          hint="Para encontrarla: «TransDelta – piloto»."
        >
          <Input id="title" name="title" defaultValue={value.title} maxLength={text} required />
        </Field>
        <Field label="Razón social de la empresa" htmlFor="companyName">
          <Input
            id="companyName"
            name="companyName"
            defaultValue={value.companyName}
            maxLength={text}
            required
          />
        </Field>
        <Field label="RIF" htmlFor="companyRif">
          <Input
            id="companyRif"
            name="companyRif"
            defaultValue={value.companyRif}
            maxLength={text}
          />
        </Field>
        <Field label="Domicilio" htmlFor="companyAddress">
          <Input
            id="companyAddress"
            name="companyAddress"
            defaultValue={value.companyAddress}
            maxLength={text}
          />
        </Field>
        <Field label="Representante" htmlFor="representativeName">
          <Input
            id="representativeName"
            name="representativeName"
            defaultValue={value.representativeName}
            maxLength={text}
          />
        </Field>
        <Field label="Cédula del representante" htmlFor="representativeId">
          <Input
            id="representativeId"
            name="representativeId"
            defaultValue={value.representativeId}
            maxLength={text}
          />
        </Field>
      </fieldset>

      <fieldset className="grid gap-3 sm:grid-cols-2">
        <legend className="mb-2 font-medium">VTP</legend>
        <Field label="Razón social de VTP" htmlFor="vtpName">
          <Input id="vtpName" name="vtpName" defaultValue={value.vtpName} maxLength={text} />
        </Field>
        <Field label="RIF de VTP" htmlFor="vtpRif">
          <Input id="vtpRif" name="vtpRif" defaultValue={value.vtpRif} maxLength={text} />
        </Field>
        <Field label="Domicilio de VTP" htmlFor="vtpAddress">
          <Input
            id="vtpAddress"
            name="vtpAddress"
            defaultValue={value.vtpAddress}
            maxLength={text}
          />
        </Field>
        <Field label="Atención y soporte (WhatsApp, teléfono)" htmlFor="supportChannel">
          <Input
            id="supportChannel"
            name="supportChannel"
            defaultValue={value.supportChannel}
            maxLength={text}
          />
        </Field>
        <Field label="Horario de soporte" htmlFor="supportHours">
          <Input
            id="supportHours"
            name="supportHours"
            defaultValue={value.supportHours}
            maxLength={text}
          />
        </Field>
      </fieldset>

      <fieldset className="grid gap-3 sm:grid-cols-2">
        <legend className="mb-2 font-medium">El piloto</legend>
        <div className="sm:col-span-2">
          <Field
            label="Rutas (una por línea)"
            htmlFor="routes"
            hint="Por ejemplo: San Félix → Tucupita."
          >
            <Textarea
              id="routes"
              name="routes"
              rows={3}
              defaultValue={value.routes}
              maxLength={PROPOSAL_LIMITS.routesLength}
            />
          </Field>
        </div>
        <Field label="Fecha de inicio" htmlFor="startDate">
          <Input id="startDate" name="startDate" type="date" defaultValue={value.startDate ?? ''} />
        </Field>
        <Field label="Duración (días)" htmlFor="durationDays">
          <Input
            id="durationDays"
            name="durationDays"
            type="number"
            inputMode="numeric"
            min={PROPOSAL_LIMITS.minDurationDays}
            max={PROPOSAL_LIMITS.maxDurationDays}
            defaultValue={value.durationDays}
            required
          />
        </Field>
        <Field
          label="Comisión durante el piloto (%)"
          htmlFor="pilotCommissionPercent"
          hint="Solo sobre boletos vendidos por la plataforma. Vacía = línea para llenar a mano."
        >
          <Input
            id="pilotCommissionPercent"
            name="pilotCommissionPercent"
            inputMode="decimal"
            defaultValue={value.pilotCommissionPercent}
          />
        </Field>
        <Field
          label="Comisión si continúan (%)"
          htmlFor="afterCommissionPercent"
          hint="Vacía = «se acuerda por escrito»."
        >
          <Input
            id="afterCommissionPercent"
            name="afterCommissionPercent"
            inputMode="decimal"
            defaultValue={value.afterCommissionPercent}
          />
        </Field>
        <Field label="Liquidación" htmlFor="settlementFrequency">
          <Select
            id="settlementFrequency"
            name="settlementFrequency"
            defaultValue={value.settlementFrequency}
          >
            {PROPOSAL_SETTLEMENT_FREQUENCIES.map((f) => (
              <option key={f} value={f}>
                {PROPOSAL_SETTLEMENT_LABELS[f]}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Política de reembolsos" htmlFor="refundPolicy">
          <Input
            id="refundPolicy"
            name="refundPolicy"
            defaultValue={value.refundPolicy}
            maxLength={text}
          />
        </Field>
        <Field label="Aviso para terminar (días)" htmlFor="noticeDays">
          <Input
            id="noticeDays"
            name="noticeDays"
            type="number"
            inputMode="numeric"
            min={PROPOSAL_LIMITS.minNoticeDays}
            max={PROPOSAL_LIMITS.maxNoticeDays}
            defaultValue={value.noticeDays}
            required
          />
        </Field>
        <Field label="Tribunales o arbitraje" htmlFor="jurisdiction">
          <Input
            id="jurisdiction"
            name="jurisdiction"
            defaultValue={value.jurisdiction}
            maxLength={text}
          />
        </Field>
        <Field label="Ciudad de la firma" htmlFor="city">
          <Input id="city" name="city" defaultValue={value.city} maxLength={text} />
        </Field>
        <label className="flex items-center gap-2 text-sm sm:col-span-2">
          <input type="checkbox" name="mayNameCompany" defaultChecked={value.mayNameCompany} />
          VTP puede nombrar a la empresa como parte del piloto sin pedir permiso otra vez
        </label>
      </fieldset>

      <div>
        <SubmitButton>{submitLabel}</SubmitButton>
      </div>
    </ActionForm>
  );
}
