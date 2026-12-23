import type { OtpChallengeResponse } from '@vtp/shared-types';
import { useState } from 'react';
import { userMessage } from '../api/errors';
import { useAuth, useCurrentUser } from '../auth/auth-context';
import { useI18n } from '../i18n/i18n-context';
import { Banner, Body, Button, Card, Field, Subheading } from '../ui/components';

/**
 * Verify a phone number with a code (WhatsApp) for the signed-in account (ADR-223): asked only
 * when something needs it, like reserving to pay in cash, never up front. Renders nothing once the
 * account has a verified phone.
 */
export function VerifyPhone({ onVerified }: { onVerified?: () => void }) {
  const { api, reload } = useAuth();
  const user = useCurrentUser();
  const t = useI18n().core.verifyPhone;
  const [phone, setPhone] = useState('');
  const [challenge, setChallenge] = useState<OtpChallengeResponse | null>(null);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (user.guest || user.phoneVerified) return null;

  const send = async () => {
    setBusy(true);
    setError(null);
    try {
      setChallenge(
        await api.request<OtpChallengeResponse>('/me/contact-verification/request', {
          method: 'POST',
          body: { channel: 'whatsapp', destination: phone.trim() },
        }),
      );
      setCode('');
    } catch (e) {
      setError(userMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const confirm = async () => {
    if (!challenge) return;
    setBusy(true);
    setError(null);
    try {
      await api.request('/me/contact-verification/confirm', {
        method: 'POST',
        body: { challengeId: challenge.challengeId, code: code.trim() },
      });
      await reload();
      onVerified?.();
    } catch (e) {
      setError(userMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card>
      <Subheading>{t.title}</Subheading>
      {challenge ? (
        <>
          <Body muted>{t.sent(challenge.destinationHint)}</Body>
          <Field
            label={t.code}
            value={code}
            onChangeText={setCode}
            keyboardType="number-pad"
            maxLength={6}
          />
          {error ? <Banner tone="error">{error}</Banner> : null}
          <Button
            title={t.confirm}
            loading={busy}
            disabled={!/^\d{6}$/.test(code.trim())}
            onPress={() => void confirm()}
          />
          <Button variant="link" title={t.change} onPress={() => setChallenge(null)} />
        </>
      ) : (
        <>
          <Body muted>{t.hint}</Body>
          <Field
            label={t.phone}
            placeholder="+58 412 1234567"
            value={phone}
            onChangeText={setPhone}
            keyboardType="phone-pad"
            autoComplete="tel"
          />
          {error ? <Banner tone="error">{error}</Banner> : null}
          <Button
            title={t.send}
            loading={busy}
            disabled={phone.replace(/\D/g, '').length < 10}
            onPress={() => void send()}
          />
        </>
      )}
    </Card>
  );
}
