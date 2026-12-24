import Link from 'next/link';
import { Card, CardContent } from '@/components/ui/card';
import { requireOrganizationPermission } from '@/lib/server/organization-access';
import { TourismForm } from '@/app/(site)/admin/tourism/tourism-form';
import { createOperatorOffer } from '../actions';

export default async function NewOperatorOfferPage({
  params,
}: PageProps<'/portal/organizations/[organizationId]/tourism/new'>) {
  const { organizationId } = await params;
  await requireOrganizationPermission(organizationId, 'organization.manage');
  return (
    <div className="flex flex-col gap-4">
      <Link
        href={`/portal/organizations/${organizationId}/tourism`}
        className="text-sm text-muted-foreground hover:underline"
      >
        ← Mis ofertas
      </Link>
      <h1 className="text-2xl font-bold tracking-tight">Nueva oferta</h1>
      <Card>
        <CardContent className="p-6">
          <TourismForm
            operator
            action={createOperatorOffer}
            submitLabel="Guardar para revisión"
            hidden={{ organizationId }}
          />
        </CardContent>
      </Card>
    </div>
  );
}
