import type { Metadata } from 'next';
import { Card, CardDescription, CardTitle, CardContent } from '@/components/ui/card';
import { OrganizationForm } from './organization-form';

export const metadata: Metadata = { title: 'Registrar organización' };

export default function NewOrganizationPage() {
  return (
    <Card>
      <CardContent className="flex flex-col gap-4 p-6">
        <div className="flex flex-col gap-1">
          <CardTitle>Registrar organización</CardTitle>
          <CardDescription>
            Serás su dueño. Podrás invitar a tu equipo mientras la administración la revisa.
          </CardDescription>
        </div>
        <OrganizationForm />
      </CardContent>
    </Card>
  );
}
