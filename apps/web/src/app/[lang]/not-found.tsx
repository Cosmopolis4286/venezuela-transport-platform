import Link from 'next/link';
import { lang } from 'next/root-params';
import { connectionText } from '@/i18n/connection';

/** A page of the public website that does not exist (a route, a booking…), in the visitor's language. */
export default async function NotFound() {
  const segment = String(await lang());
  const text = connectionText(segment);
  return (
    <div className="mx-auto flex w-full max-w-xl flex-col items-start gap-3 px-4 py-16">
      <p className="text-sm font-semibold tracking-widest text-muted-foreground">404</p>
      <h1 className="text-2xl font-semibold">{text.notFoundTitle}</h1>
      <p className="text-muted-foreground">{text.notFoundBody}</p>
      <div className="flex gap-4 pt-2 text-sm font-medium">
        <Link href={`/${segment}`} className="underline underline-offset-4">
          {text.home}
        </Link>
        <Link href={`/${segment}/buscar`} className="underline underline-offset-4">
          {text.search}
        </Link>
      </div>
    </div>
  );
}
