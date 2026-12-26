import { Banner, Button, LegalLinks, useAuth, userMessage } from '@vtp/mobile-core';
import { router } from 'expo-router';
import { useState } from 'react';
import { useT } from '@/i18n/use-t';

/**
 * Not signed in: go on without an account (a guest kept on this phone, ADR-034) or sign in.
 * Continuing accepts the Terms and Privacy Policy, as the line says.
 */
export function StartWithoutAccount({ onStarted }: { onStarted?: () => void }) {
  const { continueAsGuest } = useAuth();
  const { t } = useT();
  const [joining, setJoining] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <>
      <Button
        title={t.trip.continueNoAccount}
        loading={joining}
        onPress={() => {
          setJoining(true);
          setError(null);
          continueAsGuest()
            .then(() => onStarted?.())
            .catch((e: unknown) => setError(userMessage(e)))
            .finally(() => setJoining(false));
        }}
      />
      <LegalLinks prefix="continue" />
      {error ? <Banner tone="error">{error}</Banner> : null}
      <Button
        title={t.trip.haveAccount}
        variant="secondary"
        onPress={() => router.push('/sign-in')}
      />
    </>
  );
}
