import { OrganizationLogo } from '@/components/organizations/organization-logo';
import { requireOrganizationPermission } from '@/lib/server/organization-access';
import { Card, CardContent, CardDescription, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { ActionForm, SubmitButton } from '@/components/portal/action-form';
import { uploadOrganizationBrandLogo, removeOrganizationBrandLogo } from './actions';

export default async function OrganizationBrandPage({
  params,
}: PageProps<'/portal/organizations/[organizationId]/brand'>) {
  const { organizationId } = await params;
  const membership = await requireOrganizationPermission(organizationId, 'organization.manage');
  const { organization } = membership;
  const name = organization.tradeName ?? organization.legalName;
  return (
    <Card>
      <CardContent className="flex flex-col gap-5 p-6">
        <div className="flex flex-col gap-1">
          <CardTitle>Identidad comercial</CardTitle>
          <CardDescription>
            Carga el logo oficial de tu línea. Se mostrará en búsquedas, viajes y reservas cuando
            corresponda. Usa una imagen JPG o PNG de hasta 2 MB.
          </CardDescription>
        </div>
        <div className="flex items-center gap-4">
          <OrganizationLogo
            name={name}
            type={organization.type}
            logoUrl={organization.brandLogoUrl}
            className="h-24 w-24 rounded-xl"
          />
          <div className="flex flex-col gap-1">
            <p className="font-medium">{name}</p>
            <p className="text-sm text-muted-foreground">
              {organization.brandLogoUrl
                ? 'Logo personalizado activo'
                : 'Se utiliza el diseño predeterminado de VTP'}
            </p>
          </div>
        </div>
        <div className="flex flex-col gap-2 rounded-lg border p-4">
          <p className="text-sm font-medium">Así lo ven los pasajeros</p>
          <div className="flex flex-wrap items-center gap-x-6 gap-y-3 text-sm">
            <span className="flex items-center gap-2">
              <OrganizationLogo
                name={name}
                type={organization.type}
                logoUrl={organization.brandLogoUrl}
                className="h-8 w-8 rounded-md"
              />
              En búsquedas y viajes
            </span>
            <span className="flex items-center gap-2">
              <OrganizationLogo
                name={name}
                type={organization.type}
                logoUrl={organization.brandLogoUrl}
                className="h-12 w-12 rounded-lg"
              />
              En reservas
            </span>
          </div>
        </div>
        <ActionForm
          action={uploadOrganizationBrandLogo}
          hidden={{ organizationId }}
          className="max-w-xl"
          resetOnSuccess
        >
          <label htmlFor="brand-logo-file" className="text-sm font-medium">
            Seleccionar nuevo logo
          </label>
          <Input
            id="brand-logo-file"
            name="file"
            type="file"
            accept="image/jpeg,image/png"
            required
          />
          <p className="text-xs text-muted-foreground">
            Recomendado: imagen cuadrada, fondo transparente en PNG y buena resolución.
          </p>
          <div>
            <SubmitButton>Guardar logo</SubmitButton>
          </div>
        </ActionForm>
        {organization.brandLogoUrl ? (
          <ActionForm action={removeOrganizationBrandLogo} hidden={{ organizationId }}>
            <div>
              <SubmitButton
                confirm="Tu empresa vuelve al diseño predeterminado y se pierden los cambios de colores y estilo."
                confirmTitle="¿Restablecer el diseño?"
                confirmLabel="Sí, restablecer"
                variant="outline"
              >
                Restablecer diseño predeterminado
              </SubmitButton>
            </div>
          </ActionForm>
        ) : null}
      </CardContent>
    </Card>
  );
}
