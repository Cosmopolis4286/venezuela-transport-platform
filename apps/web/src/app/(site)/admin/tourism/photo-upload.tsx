import { ActionForm, SubmitButton } from '@/components/portal/action-form';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import type { FormState } from '@/lib/form-state';

/** Uploads a JPG or PNG into the offer's gallery (ADR-265). */
export function PhotoUpload({
  itemId,
  action,
  hidden,
}: {
  itemId: string;
  action: (state: FormState, form: FormData) => Promise<FormState>;
  hidden?: Record<string, string>;
}) {
  return (
    <Card>
      <CardContent className="flex flex-col gap-3 p-6">
        <div>
          <h2 className="text-lg font-semibold">Subir una foto</h2>
          <p className="text-sm text-muted-foreground">
            JPG o PNG de hasta 3 MB. Se agrega al final de la galería; su dirección queda en la
            lista de «Más fotos» y también puedes usarla como portada.
          </p>
        </div>
        <ActionForm action={action} resetOnSuccess>
          <input type="hidden" name="id" value={itemId} />
          {Object.entries(hidden ?? {}).map(([name, value]) => (
            <input key={name} type="hidden" name={name} value={value} />
          ))}
          <div className="flex flex-wrap items-end gap-3">
            <Input
              name="file"
              type="file"
              accept="image/jpeg,image/png"
              required
              aria-label="Foto"
            />
            <SubmitButton>Subir foto</SubmitButton>
          </div>
        </ActionForm>
      </CardContent>
    </Card>
  );
}
