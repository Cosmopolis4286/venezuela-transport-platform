import Image from 'next/image';
import { requireOrganizationPermission } from '@/lib/server/organization-access';
import { Card, CardContent, CardDescription, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { uploadOrganizationBrandLogo, removeOrganizationBrandLogo } from './actions';

export default async function OrganizationBrandPage({
  params,
}: PageProps<'/portal/organizations/[organizationId]/brand'>) {
  const { organizationId } = await params;
  const membership = await requireOrganizationPermission(organizationId, 'organization.manage');
  const { organization } = membership;
  return (
    <Card>
      <CardContent className="flex flex-col gap-5 p-6">
        <div className="flex flex-col gap-1">
          <CardTitle>Identidad comercial</CardTitle>
          <CardDescription>
            Carga el logo oficial de tu línea. Se mostrará en búsquedas, viajes y reservas cuando corresponda.
            Usa una imagen JPG o PNG de hasta 2 MB.
          </CardDescription>
        </div>
        <div className="flex items-center gap-4">
          <div className="flex h-24 w-24 shrink-0 items-center justify-center overflow-hidden rounded-xl border bg-muted">
            {organization.brandLogoUrl ? (
              <Image
                src={organization.brandLogoUrl}
                alt={`Logo de ${organization.tradeName ?? organization.legalName}`}
                width={96}
                height={96}
                unoptimized
                className="h-full w-full object-contain"
              />
            ) : (
              <span className="text-3xl font-semibold text-muted-foreground">
                {(organization.tradeName ?? organization.legalName).trim().charAt(0).toUpperCase()}
              </span>
            )}
          </div>
          <div className="flex flex-col gap-1">
            <p className="font-medium">{organization.tradeName ?? organization.legalName}</p>
            <p className="text-sm text-muted-foreground">
              {organization.brandLogoUrl ? 'Logo personalizado activo' : 'Se utiliza el diseño predeterminado de VTP'}
            </p>
          </div>
        </div>
        <form action={uploadOrganizationBrandLogo} className="flex max-w-xl flex-col gap-3">
          <input type="hidden" name="organizationId" value={organizationId} />
          <label htmlFor="brand-logo-file" className="text-sm font-medium">Seleccionar nuevo logo</label>
          <Input id="brand-logo-file" name="file" type="file" accept="image/jpeg,image/png" required />
          <p className="text-xs text-muted-foreground">Recomendado: imagen cuadrada, fondo transparente en PNG y buena resolución.</p>
          <div><Button type="submit">Guardar logo</Button></div>
        </form>
        {organization.brandLogoUrl ? (
          <form action={removeOrganizationBrandLogo}>
            <input type="hidden" name="organizationId" value={organizationId} />
            <Button type="submit" variant="outline">Restablecer diseño predeterminado</Button>
          </form>
        ) : null}
      </CardContent>
    </Card>
  );
}
