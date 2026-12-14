import { Banner, Button } from '@vtp/mobile-core';
import type { ReactNode } from 'react';
import { useT } from '@/i18n/use-t';

/** A failed load with a way out: the message and a "Try again" button (no dead ends without signal). */
export function LoadError({
  children,
  onRetry,
  loading = false,
}: {
  children: ReactNode;
  onRetry: () => void | Promise<unknown>;
  loading?: boolean;
}) {
  const { t } = useT();
  return (
    <>
      <Banner tone="error">{children}</Banner>
      <Button
        variant="secondary"
        title={t.common.retry}
        loading={loading}
        onPress={() => void onRetry()}
      />
    </>
  );
}
