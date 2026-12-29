import type { MfaRecoveryCodesResponse, MfaSetupResponse, MfaStatus } from '@vtp/shared-types';
import { useState } from 'react';
import { Linking, Share } from 'react-native';
import { userMessage } from '../api/errors';
import { useApi } from '../api/use-api';
import { useAuth, useCurrentUser } from '../auth/auth-context';
import { useI18n } from '../i18n/i18n-context';
import { Badge, Banner, Body, Button, Card, Field, Subheading } from '../ui/components';

type Step =
  | { name: 'idle' }
  /** The secret was made; the person adds it to their app and types the first code. */
  | { name: 'setup'; setup: MfaSetupResponse }
  /** Just turned on (or renewed): the recovery codes are shown once. */
  | { name: 'codes'; codes: string[] }
  | { name: 'renew' }
  | { name: 'disable' };

/**
 * Two-step verification (ADR-352) from the app (ADR-367): turn it on with an authenticator app,
 * keep the recovery codes, renew them, or turn it off. Hidden for guests and where the server has
 * no key for the secrets.
 */
export function TwoStep() {
  const { api } = useAuth();
  const user = useCurrentUser();
  const t = useI18n().core.twoStep;
  const status = useApi<MfaStatus>(user.guest ? null : '/me/mfa');
  const [step, setStep] = useState<Step>({ name: 'idle' });
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const current = status.data;
  if (user.guest || !current || !current.available) return null;

  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (e) {
      setError(userMessage(e));
    } finally {
      setBusy(false);
    }
  };
  const back = () => {
    setStep({ name: 'idle' });
    setCode('');
    setError(null);
  };

  const start = () =>
    run(async () => {
      setStep({
        name: 'setup',
        setup: await api.request<MfaSetupResponse>('/me/mfa/setup', { method: 'POST' }),
      });
      setCode('');
    });
  const enable = () =>
    run(async () => {
      const result = await api.request<MfaRecoveryCodesResponse>('/me/mfa/enable', {
        body: { code: code.trim() },
      });
      setStep({ name: 'codes', codes: result.recoveryCodes });
      setCode('');
      await status.reload();
    });
  const renew = () =>
    run(async () => {
      const result = await api.request<MfaRecoveryCodesResponse>('/me/mfa/recovery-codes', {
        body: { code: code.trim() },
      });
      setStep({ name: 'codes', codes: result.recoveryCodes });
      setCode('');
      await status.reload();
    });
  const disable = () =>
    run(async () => {
      await api.request('/me/mfa/disable', { body: { code: code.trim() } });
      back();
      await status.reload();
    });

  const codeField = (hint: string) => (
    <Field
      label={t.code}
      value={code}
      onChangeText={setCode}
      keyboardType="default"
      autoCapitalize="none"
      autoCorrect={false}
      autoComplete="one-time-code"
      maxLength={23}
      hint={hint}
    />
  );

  return (
    <Card>
      <Subheading>{t.title}</Subheading>
      {step.name === 'codes' ? (
        <>
          <Banner tone="success">{t.on}</Banner>
          <Body muted>{t.codesIntro}</Body>
          {/* Share sends them to a notes app or mail. */}
          <Body>{step.codes.join('\n')}</Body>
          <Button
            variant="secondary"
            title={t.share}
            onPress={() => void Share.share({ message: step.codes.join('\n') })}
          />
          <Button title={t.savedThem} onPress={back} />
        </>
      ) : step.name === 'setup' ? (
        <>
          <Body muted>{t.setupIntro}</Body>
          <Button
            variant="secondary"
            title={t.openApp}
            onPress={() => void Linking.openURL(step.setup.otpauthUrl).catch(() => undefined)}
          />
          <Body muted>{t.orTypeKey}</Body>
          <Body>{step.setup.secret}</Body>
          {codeField(t.codeHint)}
          {error ? <Banner tone="error">{error}</Banner> : null}
          <Button
            title={t.confirm}
            loading={busy}
            disabled={!/^\d{6}$/.test(code.trim())}
            onPress={() => void enable()}
          />
          <Button variant="link" title={t.cancel} onPress={back} />
        </>
      ) : step.name === 'renew' || step.name === 'disable' ? (
        <>
          <Body muted>{step.name === 'renew' ? t.renewIntro : t.disableIntro}</Body>
          {codeField(t.codeHint)}
          {error ? <Banner tone="error">{error}</Banner> : null}
          <Button
            variant={step.name === 'disable' ? 'danger' : 'primary'}
            title={step.name === 'renew' ? t.renewConfirm : t.disableConfirm}
            loading={busy}
            disabled={code.trim().length < 6}
            onPress={() => void (step.name === 'renew' ? renew() : disable())}
          />
          <Button variant="link" title={t.cancel} onPress={back} />
        </>
      ) : current.enabled ? (
        <>
          <Badge tone="success" label={t.statusOn} />
          <Body muted>{t.recoveryLeft(current.recoveryCodesLeft)}</Body>
          <Button variant="secondary" title={t.renew} onPress={() => setStep({ name: 'renew' })} />
          <Button variant="link" title={t.disable} onPress={() => setStep({ name: 'disable' })} />
        </>
      ) : (
        <>
          <Body muted>{t.intro}</Body>
          {error ? <Banner tone="error">{error}</Banner> : null}
          <Button title={t.turnOn} loading={busy} onPress={() => void start()} />
        </>
      )}
    </Card>
  );
}
