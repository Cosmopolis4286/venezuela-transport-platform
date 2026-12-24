import {
  LOCALES,
  TOURISM_BODY_MAX,
  TOURISM_KINDS,
  TOURISM_GALLERY_MAX,
  TOURISM_KIND_LABELS,
  TOURISM_LIST_MAX,
  TOURISM_POLICY_MAX,
  TOURISM_SLUG_PATTERN,
  TOURISM_SUMMARY_MAX,
  TOURISM_TITLE_MAX,
  type TourismItem,
} from '@vtp/shared-types';
import { ActionForm, SubmitButton } from '@/components/portal/action-form';
import { Input, Select, Textarea } from '@/components/ui/input';
import type { FormState } from '@/lib/form-state';

const LOCALE_NAMES = { es: 'Español (obligatorio)', en: 'English', 'pt-BR': 'Português' } as const;

/** The fields of a tourism offer, shared by "new" and "edit". Texts left empty fall back to Spanish. */
export function TourismForm({
  action,
  item,
  submitLabel,
  operator = false,
  hidden,
}: {
  action: (state: FormState, form: FormData) => Promise<FormState>;
  item?: TourismItem;
  submitLabel: string;
  /** An operator's form: the platform decides what shows and in what order (ADR-261). */
  operator?: boolean;
  hidden?: Record<string, string>;
}) {
  return (
    <ActionForm action={action}>
      <div className="flex flex-col gap-4">
        {item ? <input type="hidden" name="id" value={item.id} /> : null}
        {Object.entries(hidden ?? {}).map(([name, value]) => (
          <input key={name} type="hidden" name={name} value={value} />
        ))}
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <label className="flex flex-col gap-1 text-sm">
            Tipo
            <Select name="kind" defaultValue={item?.kind ?? 'package'}>
              {TOURISM_KINDS.map((kind) => (
                <option key={kind} value={kind}>
                  {TOURISM_KIND_LABELS[kind]}
                </option>
              ))}
            </Select>
          </label>
          <label className="flex flex-col gap-1 text-sm">
            Dirección (en la web: /turismo/…)
            <Input
              name="slug"
              required
              maxLength={80}
              pattern={TOURISM_SLUG_PATTERN.source}
              defaultValue={item?.slug}
              placeholder="delta-del-orinoco"
            />
          </label>
          <label className="flex flex-col gap-1 text-sm">
            Ciudad
            <Input name="city" required maxLength={80} defaultValue={item?.city} />
          </label>
          <label className="flex flex-col gap-1 text-sm">
            Estado
            <Input name="state" required maxLength={80} defaultValue={item?.state} />
          </label>
          <label className="flex flex-col gap-1 text-sm">
            Precio desde (US$ por persona)
            <Input
              name="priceFrom"
              inputMode="decimal"
              pattern="\d{1,8}([.,]\d{1,2})?"
              defaultValue={item?.priceFrom ?? ''}
              placeholder="vacío: consultar"
            />
          </label>
          <label className="flex flex-col gap-1 text-sm">
            Duración
            <Input
              name="durationLabel"
              maxLength={60}
              defaultValue={item?.durationLabel ?? ''}
              placeholder="2 días / 3 horas"
            />
          </label>
          {operator ? null : (
            <>
              <label className="flex flex-col gap-1 text-sm">
                Orden (menor primero)
                <Input
                  type="number"
                  name="position"
                  min={0}
                  max={999}
                  defaultValue={item?.position ?? 100}
                />
              </label>
              <div className="flex flex-col justify-end gap-2 text-sm">
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    name="published"
                    defaultChecked={item?.published ?? false}
                  />
                  Publicada (visible en la web)
                </label>
                <label className="flex items-center gap-2">
                  <input type="checkbox" name="featured" defaultChecked={item?.featured ?? false} />
                  Destacada
                </label>
              </div>
            </>
          )}
        </div>
        <label className="flex flex-col gap-1 text-sm">
          Más fotos (URL https, una por línea; hasta {TOURISM_GALLERY_MAX}). La «Foto» de cada
          idioma es la portada.
          <Textarea
            name="gallery"
            rows={4}
            placeholder="https://…"
            defaultValue={item?.gallery.join('\n') ?? ''}
          />
        </label>
        {item ? (
          <p className="text-xs text-muted-foreground">
            Código para consultas: <strong>{item.code}</strong>
          </p>
        ) : null}
        <div className="grid gap-4 lg:grid-cols-3">
          {LOCALES.map((locale) => (
            <div key={locale} className="flex flex-col gap-2">
              <p className="text-xs font-semibold uppercase text-muted-foreground">
                {LOCALE_NAMES[locale]}
              </p>
              <label className="flex flex-col gap-1 text-xs">
                Título
                <Input
                  name={`title:${locale}`}
                  required={locale === 'es'}
                  maxLength={TOURISM_TITLE_MAX}
                  defaultValue={item?.content[locale]?.title ?? ''}
                />
              </label>
              <label className="flex flex-col gap-1 text-xs">
                Resumen
                <Textarea
                  name={`summary:${locale}`}
                  rows={2}
                  maxLength={TOURISM_SUMMARY_MAX}
                  defaultValue={item?.content[locale]?.summary ?? ''}
                />
              </label>
              <label className="flex flex-col gap-1 text-xs">
                Foto (URL https)
                <Input
                  name={`image:${locale}`}
                  type="url"
                  maxLength={500}
                  placeholder="https://…"
                  defaultValue={item?.content[locale]?.image ?? ''}
                />
              </label>
              <label className="flex flex-col gap-1 text-xs">
                Descripción
                <Textarea
                  name={`body:${locale}`}
                  rows={6}
                  maxLength={TOURISM_BODY_MAX}
                  defaultValue={item?.content[locale]?.body ?? ''}
                />
              </label>
              <label className="flex flex-col gap-1 text-xs">
                Incluye (uno por línea)
                <Textarea
                  name={`includes:${locale}`}
                  rows={4}
                  maxLength={TOURISM_LIST_MAX}
                  defaultValue={item?.content[locale]?.includes ?? ''}
                />
              </label>
              <label className="flex flex-col gap-1 text-xs">
                No incluye (uno por línea)
                <Textarea
                  name={`excludes:${locale}`}
                  rows={3}
                  maxLength={TOURISM_LIST_MAX}
                  defaultValue={item?.content[locale]?.excludes ?? ''}
                />
              </label>
              <label className="flex flex-col gap-1 text-xs">
                Cancelación y cambios
                <Textarea
                  name={`cancellation:${locale}`}
                  rows={3}
                  maxLength={TOURISM_POLICY_MAX}
                  defaultValue={item?.content[locale]?.cancellation ?? ''}
                />
              </label>
            </div>
          ))}
        </div>
        <div>
          <SubmitButton>{submitLabel}</SubmitButton>
        </div>
      </div>
    </ActionForm>
  );
}
