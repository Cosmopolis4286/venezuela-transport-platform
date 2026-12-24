import { whatsappLink } from '@vtp/shared-types';
import { CircleHelp, MessageCircle } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { Card, CardDescription, CardTitle, CardContent } from '@/components/ui/card';
import { getSupport } from '@/lib/server/network';
import { OrganizationForm } from './organization-form';

export const metadata: Metadata = { title: 'Registrar organización' };

export default function NewOrganizationPage() {
  return (
    <div className="grid items-start gap-4 lg:grid-cols-[1fr_16rem]">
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
      <Suspense fallback={null}>
        <HelpBox />
      </Suspense>
    </div>
  );
}

/** Help where the questions come up: what to have at hand and a person to ask. */
async function HelpBox() {
  const { whatsapp } = await getSupport();
  return (
    <aside aria-label="Ayuda" className="flex flex-col gap-3 rounded-xl border bg-card p-4 text-sm">
      <p className="flex items-center gap-2 font-semibold">
        <CircleHelp className="h-4 w-4 text-primary" aria-hidden /> ¿Necesitas ayuda?
      </p>
      <p className="text-muted-foreground">
        Ten a la mano el RIF y los datos de contacto de tu empresa o línea.
      </p>
      {whatsapp ? (
        <a
          className="inline-flex items-center gap-2 font-medium text-primary hover:underline"
          href={whatsappLink(
            whatsapp,
            'Hola, necesito ayuda para registrar mi organización en VTP.',
          )}
          target="_blank"
          rel="noopener noreferrer"
        >
          <MessageCircle className="h-4 w-4" aria-hidden /> Escríbenos por WhatsApp
        </a>
      ) : null}
      <Link className="font-medium text-primary hover:underline" href="/portal/help">
        Ayuda y soporte
      </Link>
    </aside>
  );
}
