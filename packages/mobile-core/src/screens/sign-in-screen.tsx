import type { OtpChallengeResponse, OtpChannel } from '@vtp/shared-types';
import { useEffect, useState } from 'react';
import { ApiError, userMessage } from '../api/errors';
import { useAuth } from '../auth/auth-context';
import { useI18n } from '../i18n/i18n-context';
import { LegalLinks } from '../legal/legal-links';
import { Banner, Body, Button, Field, PageTitle, Screen, Segmented } from '../ui/components';

type Mode = 'code' | 'password' | 'reset' | 'accessCode';

/** Seconds left until `iso`, ticking every second (0 once reached). */
function useSecondsUntil(iso: string | undefined): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!iso) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [iso]);
  return iso ? Math.max(0, Math.ceil((Date.parse(iso) - now) / 1000)) : 0;
}

/**
 * Sign in with a one-time code (creates the account on first use) or with e-mail and password.
 * Navigation happens through the auth state, so this screen has no router dependency.
 */
export function SignInScreen({
  title,
  subtitle,
  onRegister,
  accessCode = false,
}: {
  title: string;
  subtitle: string;
  onRegister: () => void;
  /** Offer entering with a company's one-use access code (drivers without e-mail). */
  accessCode?: boolean;
}) {
  const { state } = useAuth();
  const { core } = useI18n();
  const t = core.signIn;
  const [mode, setMode] = useState<Mode>('code');
  const notice = state.status === 'signedOut' ? state.notice : undefined;

  // The password or code was right and the account asks for its second step (ADR-366).
  if (state.status === 'mfaPending') {
    return (
      <Screen safeTop>
        <PageTitle title={t.mfaTitle} subtitle={t.mfaIntro} />
        <MfaStep />
      </Screen>
    );
  }

  return (
    <Screen safeTop>
      <PageTitle title={title} subtitle={subtitle} />
      {notice ? <Banner tone="warning">{notice}</Banner> : null}
      {mode === 'reset' ? (
        <ResetPassword onBack={() => setMode('password')} />
      ) : (
        <>
          <Segmented
            options={[
              { value: 'code', label: t.withCode },
              { value: 'password', label: t.withPassword },
              ...(accessCode ? [{ value: 'accessCode' as const, label: t.withAccessCode }] : []),
            ]}
            value={mode}
            onChange={setMode}
            // Three options with a long label (drivers' access code) do not fit in one row.
            variant={accessCode ? 'chips' : 'tabs'}
          />
          {mode === 'code' ? (
            <CodeSignIn />
          ) : mode === 'accessCode' ? (
            <AccessCodeSignIn />
          ) : (
            <PasswordSignIn onForgot={() => setMode('reset')} onUseCode={() => setMode('code')} />
          )}
        </>
      )}
      <Button variant="link" title={t.noAccount} onPress={onRegister} />
    </Screen>
  );
}

function CodeSignIn() {
  const { requestCode, verifyCode } = useAuth();
  const t = useI18n().core.signIn;
  const channels: { value: OtpChannel; label: string }[] = [
    { value: 'sms', label: 'SMS' },
    { value: 'whatsapp', label: 'WhatsApp' },
    { value: 'email', label: t.email },
  ];
  const [channel, setChannel] = useState<OtpChannel>('sms');
  const [destination, setDestination] = useState('');
  const [challenge, setChallenge] = useState<OtpChallengeResponse | null>(null);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const resendIn = useSecondsUntil(challenge?.resendAvailableAt);
  const isEmail = channel === 'email';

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

  const send = () =>
    run(async () => {
      setChallenge(await requestCode(channel, destination.trim()));
      setCode('');
    });

  if (!challenge) {
    return (
      <>
        <Segmented
          label={t.receiveCodeBy}
          options={channels}
          value={channel}
          onChange={setChannel}
          variant="tabs"
        />
        <Field
          label={isEmail ? t.emailAddress : t.phoneNumber}
          hint={isEmail ? undefined : t.phoneHint}
          value={destination}
          onChangeText={setDestination}
          keyboardType={isEmail ? 'email-address' : 'phone-pad'}
          autoCapitalize="none"
          autoComplete={isEmail ? 'email' : 'tel'}
          textContentType={isEmail ? 'emailAddress' : 'telephoneNumber'}
          onSubmitEditing={send}
        />
        {error ? <Banner tone="error">{error}</Banner> : null}
        <Button
          size="large"
          title={t.sendCode}
          onPress={send}
          loading={busy}
          disabled={!destination.trim()}
        />
      </>
    );
  }

  const verify = (typed = code) => run(() => verifyCode(challenge.challengeId, typed));
  return (
    <>
      <Body>{t.codeSentTo(challenge.destinationHint)}</Body>
      <Field
        label={t.code}
        value={code}
        onChangeText={(text) => {
          const digits = text.replace(/\D/g, '').slice(0, 6);
          setCode(digits);
          // The sixth digit signs in by itself (also what an SMS autofill delivers).
          if (digits.length === 6 && !busy) void verify(digits);
        }}
        keyboardType="number-pad"
        autoComplete="one-time-code"
        textContentType="oneTimeCode"
        maxLength={6}
        autoFocus
        onSubmitEditing={() => void verify()}
      />
      {error ? <Banner tone="error">{error}</Banner> : null}
      <Button
        size="large"
        title={t.enter}
        onPress={() => void verify()}
        loading={busy}
        disabled={code.length !== 6}
      />
      <LegalLinks prefix="continue" />
      <Button
        variant="secondary"
        title={resendIn > 0 ? t.resendIn(resendIn) : t.resend}
        onPress={send}
        disabled={busy || resendIn > 0}
      />
      <Button variant="link" title={t.useAnother} onPress={() => setChallenge(null)} />
    </>
  );
}

function AccessCodeSignIn() {
  const { signInWithAccessCode } = useAuth();
  const t = useI18n().core.signIn;
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      await signInWithAccessCode(code);
    } catch (e) {
      setError(userMessage(e));
      setBusy(false);
    }
  };

  return (
    <>
      <Field
        label={t.accessCode}
        hint={t.accessCodeHint}
        value={code}
        onChangeText={(text) =>
          setCode(
            text
              .toUpperCase()
              .replace(/[^A-Z0-9]/g, '')
              .slice(0, 8),
          )
        }
        autoCapitalize="characters"
        autoCorrect={false}
        maxLength={8}
        onSubmitEditing={submit}
      />
      {error ? <Banner tone="error">{error}</Banner> : null}
      <Button
        size="large"
        title={t.enter}
        onPress={submit}
        loading={busy}
        disabled={code.length !== 8}
      />
      <LegalLinks prefix="continue" />
    </>
  );
}

function PasswordSignIn({ onForgot, onUseCode }: { onForgot: () => void; onUseCode: () => void }) {
  const { signInWithPassword } = useAuth();
  const t = useI18n().core.signIn;
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // After a few wrong passwords the server asks for a captcha (ADR-354); the apps have none, so
  // they send the person to the sign-in with a code instead (ADR-366).
  const [captcha, setCaptcha] = useState(false);

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      await signInWithPassword(email.trim(), password);
    } catch (e) {
      if (e instanceof ApiError && e.reason === 'CAPTCHA_REQUIRED') {
        setCaptcha(true);
        setError(t.captchaUseCode);
      } else {
        setError(userMessage(e));
      }
      setBusy(false);
    }
  };

  return (
    <>
      <Field
        label={t.emailAddress}
        value={email}
        onChangeText={setEmail}
        keyboardType="email-address"
        autoCapitalize="none"
        autoComplete="email"
        textContentType="username"
      />
      <Field
        label={t.password}
        value={password}
        onChangeText={setPassword}
        secureTextEntry
        autoComplete="current-password"
        textContentType="password"
        onSubmitEditing={submit}
      />
      {error ? <Banner tone="error">{error}</Banner> : null}
      {captcha ? <Button title={t.useCodeInstead} onPress={onUseCode} /> : null}
      <Button
        size="large"
        title={t.enter}
        variant={captcha ? 'secondary' : undefined}
        onPress={submit}
        loading={busy}
        disabled={!email.trim() || !password}
      />
      <Button variant="link" title={t.forgot} onPress={onForgot} />
    </>
  );
}

/** Forgotten password: an e-mailed code, then the new password (twice); signs in. */
function ResetPassword({ onBack }: { onBack: () => void }) {
  const { forgotPassword, resetPassword } = useAuth();
  const t = useI18n().core.signIn;
  const [email, setEmail] = useState('');
  const [challenge, setChallenge] = useState<OtpChallengeResponse | null>(null);
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [repeat, setRepeat] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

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
  const send = () => run(async () => setChallenge(await forgotPassword(email.trim())));
  const submit = () => {
    if (password !== repeat) {
      setError(t.mismatch);
      return;
    }
    void run(() => resetPassword(challenge!.challengeId, code, password));
  };

  return (
    <>
      <Body>{t.forgotIntro}</Body>
      {challenge ? (
        <>
          <Banner tone="success">{t.resetSent(challenge.destinationHint)}</Banner>
          <Field
            label={t.code}
            value={code}
            onChangeText={(text) => setCode(text.replace(/\D/g, '').slice(0, 6))}
            keyboardType="number-pad"
            autoComplete="one-time-code"
            textContentType="oneTimeCode"
            maxLength={6}
            autoFocus
          />
          <Field
            label={t.newPassword}
            value={password}
            onChangeText={setPassword}
            secureTextEntry
            autoComplete="new-password"
            textContentType="newPassword"
          />
          <Field
            label={t.repeatPassword}
            value={repeat}
            onChangeText={setRepeat}
            secureTextEntry
            autoComplete="new-password"
            textContentType="newPassword"
            onSubmitEditing={submit}
          />
          {error ? <Banner tone="error">{error}</Banner> : null}
          <Button
            size="large"
            title={t.resetSubmit}
            onPress={submit}
            loading={busy}
            disabled={code.length !== 6 || !password || !repeat}
          />
        </>
      ) : (
        <>
          <Field
            label={t.emailAddress}
            value={email}
            onChangeText={setEmail}
            keyboardType="email-address"
            autoCapitalize="none"
            autoComplete="email"
            textContentType="emailAddress"
            onSubmitEditing={send}
          />
          {error ? <Banner tone="error">{error}</Banner> : null}
          <Button
            size="large"
            title={t.sendCode}
            onPress={send}
            loading={busy}
            disabled={!email.trim()}
          />
        </>
      )}
      <Button variant="link" title={t.backToSignIn} onPress={onBack} />
    </>
  );
}

/** The second step: the code from the authenticator app, or a recovery code (ADR-366). */
function MfaStep() {
  const { verifyMfa, cancelMfa } = useAuth();
  const t = useI18n().core.signIn;
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      await verifyMfa(code);
    } catch (e) {
      setError(userMessage(e));
      setBusy(false);
    }
  };

  return (
    <>
      <Field
        label={t.mfaCode}
        value={code}
        onChangeText={setCode}
        keyboardType="default"
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="one-time-code"
        textContentType="oneTimeCode"
        maxLength={23}
        onSubmitEditing={submit}
      />
      {error ? <Banner tone="error">{error}</Banner> : null}
      <Button
        size="large"
        title={t.mfaVerify}
        onPress={submit}
        loading={busy}
        disabled={code.trim().length < 6}
      />
      <Button variant="link" title={t.mfaCancel} onPress={() => void cancelMfa()} />
    </>
  );
}
