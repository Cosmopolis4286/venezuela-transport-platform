import {
  HELP_SUGGESTION_MESSAGE,
  helpSteps,
  whatsappLink,
  type HelpAudience,
  type HelpEntry,
} from '@vtp/shared-types';
import { PageTitle } from '@/components/layout/page-header';
import { Card, CardContent, CardDescription, CardTitle } from '@/components/ui/card';
import { apiRequest } from '@/lib/server/api';
import { getSupport } from '@/lib/server/network';

/** FAQ, guides, news and support for operators (ADR-171). The platform edits the content in the admin panel (ADR-172). */
export async function HelpCenter({ audience }: { audience: HelpAudience }) {
  const number = (await getSupport()).whatsapp;
  const entries = await apiRequest<HelpEntry[]>(`/help?audience=${audience}&locale=es`, {
    auth: false,
  });
  const faq = entries.filter((entry) => entry.kind === 'faq');
  const guides = entries.filter((entry) => entry.kind === 'guide');
  const news = entries.filter((entry) => entry.kind === 'news');
  return (
    <>
      <div className="flex flex-col gap-2">
        <PageTitle>Ayuda y soporte</PageTitle>
        <p className="text-sm text-muted-foreground">
          Respuestas rápidas, guías paso a paso y cómo hablar con nosotros.
        </p>
      </div>

      <Card id="soporte">
        <CardContent className="flex flex-col gap-3">
          <CardTitle>Soporte y sugerencias</CardTitle>
          <CardDescription>
            Si algo no funciona o tienes una idea para mejorar la plataforma, escríbenos.
            {number ? '' : ' El número de soporte todavía no está configurado.'}
          </CardDescription>
          {number ? (
            <div className="flex flex-wrap gap-4 text-sm font-medium">
              <a
                href={whatsappLink(number, 'Hola, necesito ayuda con la plataforma VTP.')}
                target="_blank"
                rel="noopener noreferrer"
                className="text-teal hover:underline"
              >
                Escribir a soporte por WhatsApp
              </a>
              <a
                href={whatsappLink(number, HELP_SUGGESTION_MESSAGE)}
                target="_blank"
                rel="noopener noreferrer"
                className="text-teal hover:underline"
              >
                Enviar una sugerencia
              </a>
            </div>
          ) : null}
        </CardContent>
      </Card>

      <section className="flex flex-col gap-3" aria-labelledby="faq">
        <h2 id="faq" className="text-lg font-semibold text-navy dark:text-foreground">
          Preguntas frecuentes
        </h2>
        {faq.map((item) => (
          <details
            key={item.id}
            className="rounded-lg border bg-card p-4 [&_summary]:cursor-pointer"
          >
            <summary className="font-medium">{item.title}</summary>
            <p className="mt-2 whitespace-pre-line text-sm text-muted-foreground">{item.body}</p>
          </details>
        ))}
      </section>

      <section className="flex flex-col gap-3" aria-labelledby="guias">
        <h2 id="guias" className="text-lg font-semibold text-navy dark:text-foreground">
          Guías
        </h2>
        {guides.map((guide) => (
          <details
            key={guide.id}
            className="rounded-lg border bg-card p-4 [&_summary]:cursor-pointer"
          >
            <summary className="font-medium">{guide.title}</summary>
            <ol className="mt-3 list-decimal space-y-1 pl-5 text-sm">
              {helpSteps(guide.body).map((step) => (
                <li key={step}>{step}</li>
              ))}
            </ol>
          </details>
        ))}
      </section>

      <section className="flex flex-col gap-3" aria-labelledby="novedades">
        <h2 id="novedades" className="text-lg font-semibold text-navy dark:text-foreground">
          Novedades
        </h2>
        {news.map((item) => (
          <Card key={item.id}>
            <CardContent className="flex flex-col gap-1">
              <CardTitle>{item.title}</CardTitle>
              {item.date ? <p className="text-xs text-muted-foreground">{item.date}</p> : null}
              <p className="text-sm">{item.body}</p>
            </CardContent>
          </Card>
        ))}
      </section>
    </>
  );
}
