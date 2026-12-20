import {
  HELP_FAQ,
  HELP_GUIDES,
  HELP_NEWS,
  HELP_SUGGESTION_MESSAGE,
  forHelpAudience,
  whatsappLink,
  type HelpAudience,
} from '@vtp/shared-types';
import { PageTitle } from '@/components/layout/page-header';
import { Card, CardContent, CardDescription, CardTitle } from '@/components/ui/card';
import { getSupport } from '@/lib/server/network';

const REPO_DOCS =
  'https://github.com/cosmopolis4286/venezuela-transport-platform/blob/main/docs/guides';

/** FAQ, guides, news and support for operators (ADR-170). Content lives in `@vtp/shared-types`. */
export async function HelpCenter({ audience }: { audience: HelpAudience }) {
  const number = (await getSupport()).whatsapp;
  const faq = forHelpAudience(HELP_FAQ, audience);
  const guides = forHelpAudience(HELP_GUIDES, audience);
  const news = forHelpAudience(HELP_NEWS, audience);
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
            <summary className="font-medium">{item.question}</summary>
            <p className="mt-2 text-sm text-muted-foreground">{item.answer}</p>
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
            <summary className="font-medium">
              {guide.title}
              <span className="ml-2 text-sm font-normal text-muted-foreground">
                {guide.summary}
              </span>
            </summary>
            <ol className="mt-3 list-decimal space-y-1 pl-5 text-sm">
              {guide.steps.map((step) => (
                <li key={step}>{step}</li>
              ))}
            </ol>
            {guide.doc ? (
              <a
                href={`${REPO_DOCS}/${guide.doc}`}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-3 inline-block text-sm font-medium text-teal hover:underline"
              >
                Guía completa
              </a>
            ) : null}
          </details>
        ))}
      </section>

      <section className="flex flex-col gap-3" aria-labelledby="novedades">
        <h2 id="novedades" className="text-lg font-semibold text-navy dark:text-foreground">
          Novedades
        </h2>
        {news.map((item) => (
          <Card key={item.title}>
            <CardContent className="flex flex-col gap-1">
              <CardTitle>{item.title}</CardTitle>
              <p className="text-xs text-muted-foreground">{item.date}</p>
              <p className="text-sm">{item.text}</p>
            </CardContent>
          </Card>
        ))}
      </section>
    </>
  );
}
