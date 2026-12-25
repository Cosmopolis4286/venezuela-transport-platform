import type { DriverPhotoForReview } from '@vtp/shared-types';
import { ActionForm, SubmitButton } from '@/components/portal/action-form';
import { Card, CardDescription, CardTitle, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import type { FormState } from '@/lib/form-state';
import { formatDate } from '@/lib/labels';

/**
 * Drivers' selfies waiting for review ("Vecino verificado", ADR-053), for platform staff or for
 * the driver's company. Approved, passengers see it on their paid trips.
 */
export function DriverPhotoQueue({
  photos,
  photoHref,
  action,
  hidden = {},
}: {
  photos: DriverPhotoForReview[];
  /** Where the page streams each photo from (a route handler with the session). */
  photoHref: (photoId: string) => string;
  action: (state: FormState, form: FormData) => Promise<FormState>;
  hidden?: Record<string, string>;
}) {
  return (
    <Card>
      <CardContent className="flex flex-col gap-4 p-6">
        <div className="flex flex-col gap-1">
          <CardTitle>Fotos de conductores · {photos.length}</CardTitle>
          <CardDescription>
            Aprueba solo si es una foto real de la cara del conductor, de frente y reconocible: la
            ven sus pasajeros antes de subir. Para rechazar indica el motivo (lo ve el conductor).
          </CardDescription>
        </div>
        {photos.length === 0 ? (
          <p className="text-sm text-muted-foreground">No hay fotos por revisar.</p>
        ) : (
          <ul className="flex flex-col divide-y">
            {photos.map((photo) => {
              const name =
                [photo.driver.firstName, photo.driver.lastName].filter(Boolean).join(' ') ||
                'Conductor';
              return (
                <li key={photo.id} className="flex flex-wrap items-start gap-4 py-4">
                  {/* eslint-disable-next-line @next/next/no-img-element -- private image behind the session */}
                  <img
                    src={photoHref(photo.id)}
                    alt={`Foto de ${name}`}
                    width={128}
                    height={128}
                    className="size-32 rounded-full border object-cover"
                  />
                  <div className="flex flex-1 flex-col gap-3">
                    <p className="font-medium">{name}</p>
                    <p className="text-sm text-muted-foreground">
                      Enviada {formatDate(photo.uploadedAt)}
                      {photo.replacesApproved ? ' · reemplaza la foto aprobada' : ''}
                    </p>
                    <ActionForm action={action} hidden={{ ...hidden, photoId: photo.id }}>
                      <div className="flex flex-wrap gap-2">
                        <Input
                          name="reason"
                          maxLength={500}
                          minLength={3}
                          placeholder="Motivo (obligatorio para rechazar)"
                          className="max-w-sm"
                        />
                        <SubmitButton name="decision" value="approve" size="sm">
                          Aprobar
                        </SubmitButton>
                        <SubmitButton
                          confirm="Se rechaza la foto y el conductor recibe el motivo; tendrá que subir otra."
                          confirmTitle="¿Rechazar la foto?"
                          confirmLabel="Sí, rechazar"
                          name="decision"
                          value="reject"
                          size="sm"
                          variant="outline"
                        >
                          Rechazar
                        </SubmitButton>
                      </div>
                    </ActionForm>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
