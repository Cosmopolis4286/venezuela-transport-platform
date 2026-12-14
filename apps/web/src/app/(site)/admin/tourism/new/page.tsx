import type { Metadata } from 'next';
import Link from 'next/link';
import { Card, CardContent } from '@/components/ui/card';
import { requirePlatformPermission } from '@/lib/server/session';
import { createTourismItem } from '../actions';
import { TourismForm } from '../tourism-form';

export const metadata: Metadata = { title: 'Nueva oferta de turismo' };

export default async function NewTourismItemPage() {
  await requirePlatformPermission('site.manage');
  return (
    <>
      <div className="flex flex-col gap-2">
        <Link href="/admin/tourism" className="text-sm text-muted-foreground hover:underline">
          ← Turismo
        </Link>
        <h1 className="text-2xl font-bold tracking-tight">Nueva oferta</h1>
      </div>
      <Card>
        <CardContent className="p-6">
          <TourismForm action={createTourismItem} submitLabel="Crear oferta" />
        </CardContent>
      </Card>
    </>
  );
}
