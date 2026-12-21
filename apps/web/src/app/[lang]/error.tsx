'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useOnline } from '@/components/site/connection-banner';
import { Button } from '@/components/ui/button';
import { connectionText, segmentOf } from '@/i18n/connection';

/** Error page of the public website, in the visitor's language; says so when the cause is no network. */
export default function Error({ error, retry }: { error: unknown; retry: () => void }) {
  const segment = segmentOf(usePathname());
  const text = connectionText(segment);
  const online = useOnline();
  const reference = error instanceof Error && 'digest' in error ? String(error.digest) : null;
  return (
    <div
      role="alert"
      className="mx-auto flex w-full max-w-xl flex-col items-start gap-3 px-4 py-16"
    >
      <h1 className="text-2xl font-semibold">{text.errorTitle}</h1>
      <p className="text-muted-foreground">{online ? text.errorBody : text.errorOffline}</p>
      {reference ? <p className="font-mono text-xs text-muted-foreground">{reference}</p> : null}
      <div className="flex gap-3">
        <Button type="button" onClick={() => retry()}>
          {text.retry}
        </Button>
        <Link href={`/${segment}`} className="self-center text-sm hover:underline">
          {text.home}
        </Link>
      </div>
    </div>
  );
}
