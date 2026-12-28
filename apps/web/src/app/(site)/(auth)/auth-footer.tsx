import { DEFAULT_BRAND, LEGAL_PAGES, type SiteBrand } from '@vtp/shared-types';
import { Lock } from 'lucide-react';
import Link from 'next/link';

/** The footer of the sign-in screens: brand and tagline, a reassurance and the legal links. */
export function AuthFooter({ brand }: { brand?: SiteBrand }) {
  const name = brand?.name ?? DEFAULT_BRAND.name;
  const link =
    'rounded-sm underline-offset-4 transition-colors hover:text-foreground hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring';
  return (
    <footer className="border-t border-slate-200/70 bg-gradient-to-r from-white via-slate-50 to-white dark:border-white/10 dark:from-navy-800 dark:via-navy-700 dark:to-navy-800 px-4 py-5 text-xs text-muted-foreground lg:px-8">
      <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-3 text-center sm:flex-row sm:text-left">
        <div className="flex flex-col gap-0.5">
          <span className="font-medium text-foreground/80">
            © {new Date().getFullYear()} {name}
          </span>
          {brand?.tagline ? <span>{brand.tagline}</span> : null}
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-full bg-teal-50 px-3 py-1 text-teal-800 dark:bg-teal-500/15 dark:text-teal-200">
          <Lock className="h-3 w-3" aria-hidden />
          Conexión segura · tus datos están protegidos
        </span>
        <nav
          aria-label="Información legal"
          className="flex flex-wrap justify-center gap-x-5 gap-y-1"
        >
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
