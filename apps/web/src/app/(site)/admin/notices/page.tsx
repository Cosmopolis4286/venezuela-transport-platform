import type { Metadata } from 'next';
import { PageTitle } from '@/components/layout/page-header';
import { NoticesInbox } from '@/components/notices/notices-inbox';

export const metadata: Metadata = { title: 'Mis avisos' };

/** All the notices of the signed-in person, newest first (ADR-341); the list loads in the browser. */
export default function NoticesPage() {
  return (
    <>
      <PageTitle>Mis avisos</PageTitle>
      <p className="text-sm text-muted-foreground">
        Lo que pasó en tus viajes, pagos y cuenta. Toca un aviso para abrir lo que dice.
      </p>
      <NoticesInbox />
    </>
  );
}
