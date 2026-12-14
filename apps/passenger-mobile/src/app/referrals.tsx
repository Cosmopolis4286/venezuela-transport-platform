import {
  Banner,
  Body,
  Button,
  Card,
  Field,
  Screen,
  Subheading,
  useApi,
  useAuth,
  useToast,
  userMessage,
} from '@vtp/mobile-core';
import { normalizeReferralCode, type ReferralSummary } from '@vtp/shared-types';
import { useState } from 'react';
import { ActivityIndicator, Share } from 'react-native';
import { LoadError } from '@/components/load-error';
import { useT } from '@/i18n/use-t';

/** The passenger's invitation code, the friends who used it and the fee-free bookings earned. */
export default function ReferralsScreen() {
  const { t, locale } = useT();
  const { api } = useAuth();
  const toast = useToast();
  const summary = useApi<ReferralSummary>('/me/referrals');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const data = summary.data;

  const apply = async () => {
    setBusy(true);
    setError(null);
    try {
      await api.request<ReferralSummary>('/me/referrals/apply', {
        method: 'POST',
        body: { code },
      });
      setCode('');
      toast.show(t.referrals.applied, 'success');
      summary.reload();
    } catch (e) {
      setError(userMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen>
      {summary.error && !data ? (
        <LoadError loading={summary.loading} onRetry={summary.reload}>
          {summary.error.userMessage}
        </LoadError>
      ) : null}
      {!data && summary.loading ? <ActivityIndicator /> : null}
      {data && !data.enabled ? (
        <Card>
          <Body muted>{t.referrals.unavailable}</Body>
        </Card>
      ) : null}
      {data?.enabled ? (
        <>
          <Card>
            <Subheading>{t.referrals.title}</Subheading>
            <Body muted>{t.referrals.intro(data.creditDays)}</Body>
            <Body>{t.referrals.yourCode}</Body>
            <Subheading>{data.code}</Subheading>
            <Button
              title={t.referrals.share}
              onPress={() => void Share.share({ message: t.referrals.shareText(data.code) })}
            />
            <Body muted>{t.referrals.stats(data.invited, data.rewarded)}</Body>
            <Body muted>{t.referrals.cap(data.monthlyCap)}</Body>
          </Card>
          <Card>
            <Body>
              {data.availableCredits > 0
                ? t.referrals.credits(data.availableCredits)
                : t.referrals.creditsNone}
            </Body>
            {data.nextCreditExpiresAt ? (
              <Body muted>
                {t.referrals.expires(
                  new Date(data.nextCreditExpiresAt).toLocaleDateString(locale, {
                    day: 'numeric',
                    month: 'long',
                    timeZone: 'America/Caracas',
                  }),
                )}
              </Body>
            ) : null}
          </Card>
          {data.canApplyCode ? (
            <Card>
              <Subheading>{t.referrals.haveCode}</Subheading>
              <Field
                label={t.referrals.codeLabel}
                value={code}
                onChangeText={(text) => setCode(normalizeReferralCode(text))}
                autoCapitalize="characters"
                autoCorrect={false}
                maxLength={7}
              />
              <Button
                title={t.referrals.apply}
                onPress={() => void apply()}
                disabled={busy || code.length !== 7}
                loading={busy}
              />
            </Card>
          ) : null}
        </>
      ) : null}
      {error ? <Banner tone="error">{error}</Banner> : null}
    </Screen>
  );
}
