import type { ReactNode } from 'react';
import { useI18n } from '../i18n/i18n-context';
import { Banner, Button } from './components';

/**
 * A failed load with a way out: the message and a «Try again» button, so that nobody is left
 * on a dead end when the signal drops (ADR-380). Pass the resource's `reload` as `onRetry`.
 */
export function LoadError({
  children,
  onRetry,
  loading = false,
}: {
  children: ReactNode;
  onRetry: () => void | Promise<unknown>;
  loading?: boolean;
}) {
  const { core } = useI18n();
  return (
    <>
      <Banner tone="error">{children}</Banner>
      <Button
        variant="secondary"
        title={core.loadError.retry}
        loading={loading}
        onPress={() => void onRetry()}
      />
    </>
  );
}
