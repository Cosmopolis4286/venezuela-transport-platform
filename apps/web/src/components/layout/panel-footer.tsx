import { DEFAULT_BRAND, LEGAL_PAGES, type SiteBrand } from '@vtp/shared-types';
import Link from 'next/link';

/**
 * A one-line footer for the panels and the sign-in screens (ADR-124): the brand, the legal pages
 * and the public site. The big footer belongs to the public website only.
 */
export function PanelFooter({ brand }: { brand?: SiteBrand }) {
  const link = 'hover:text-foreground hover:underline';
  return (
    <footer className="border-t bg-background/60 px-4 py-4 text-xs text-muted-foreground lg:px-8">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-6 gap-y-2">
        <span>© {brand?.name ?? DEFAULT_BRAND.name}</span>
        <nav aria-label="Información legal" className="flex flex-wrap gap-x-4 gap-y-1">
          <Link href={`/es/legal/${LEGAL_PAGES.terms}`} hrefLang="es" className={link}>
            Términos
          </Link>
          <Link href={`/es/legal/${LEGAL_PAGES.privacy}`} hrefLang="es" className={link}>
            Privacidad
          </Link>
          <Link href="/es" hrefLang="es" className={link}>
            Sitio público
          </Link>
        </nav>
      </div>
    </footer>
  );
}
