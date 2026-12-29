import type { PlatformPermission, PlatformRole } from './organizations.js';

/** Which application a session belongs to. Sessions are never shared between apps. */
export const AUTH_CLIENTS = ['web', 'passenger', 'transport'] as const;
export type AuthClient = (typeof AUTH_CLIENTS)[number];

export const OTP_CHANNELS = ['sms', 'whatsapp', 'email'] as const;
export type OtpChannel = (typeof OTP_CHANNELS)[number];

/**
 * `login` signs in (creating the account if needed); `verify_contact` confirms a contact of the
 * signed-in user; `password_reset` lets someone who forgot their password choose a new one.
 */
export const OTP_PURPOSES = ['login', 'verify_contact', 'password_reset'] as const;
export type OtpPurpose = (typeof OTP_PURPOSES)[number];

/** `deleted`: the person deleted the account; its personal data was erased. */
export type UserStatus = 'active' | 'suspended' | 'deleted';

export interface UserProfile {
  id: string;
  email: string | null;
  emailVerified: boolean;
  /** E.164, e.g. `+584121234567`. */
  phone: string | null;
  phoneVerified: boolean;
  firstName: string | null;
  lastName: string | null;
  /** Timestamp used to refresh the authenticated profile photo in clients. */
  profilePhotoUpdatedAt?: string | null;
  status: UserStatus;
  /** True once a platform reviewer approved the user's KYC application. */
  identityVerified: boolean;
  /** Platform staff role (`admin`, `reviewer`), or null for regular users. */
  platformRole: PlatformRole | null;
  /** Only on `GET /me`: this session still has to pass two-step verification (ADR-366). */
  mfaPending?: boolean;
  /** What that role may do now, with the admins' edits (ADR-154); empty for regular users. */
  platformPermissions: PlatformPermission[];
  /** Version of the Terms and Privacy Policy the user accepted (`LEGAL_VERSION`), or null. */
  termsVersion: string | null;
  /**
   * A guest (ADR-034): created by the passenger app to buy without registering. Its trips stay on
   * the phone and move to the person's account when they register or sign in there.
   */
  guest: boolean;
  createdAt: string;
}

/** Opaque bearer tokens. Store the refresh token in secure storage (Keychain/Keystore, httpOnly cookie). */
export interface AuthTokens {
  tokenType: 'Bearer';
  accessToken: string;
  accessTokenExpiresAt: string;
  refreshToken: string;
  refreshTokenExpiresAt: string;
}

export interface AuthResponse {
  user: UserProfile;
  tokens: AuthTokens;
  /**
   * The account has two-step verification and this session has not passed it yet: every route but
   * `/me`, `/me/mfa/*` and sign-out answers 403 `MFA_REQUIRED` until `POST /me/mfa/verify` (ADR-352).
   * (`/me`, `/me/mfa` status, set-up and sign-out are the exceptions, ADR-366.)
   */
  mfaRequired?: boolean;
}

/** `POST /api/v1/auth/register` */
export interface RegisterRequest {
  email: string;
  password: string;
  firstName: string;
  lastName: string;
  client: AuthClient;
  /** Must be true: the person accepts the current Terms and Privacy Policy. */
  acceptTerms: true;
}

/** `POST /api/v1/auth/guest`: buy without registering (passenger app). */
export interface GuestRequest {
  client: AuthClient;
  /** Must be true: the person accepts the current Terms and Privacy Policy. */
  acceptTerms: true;
}

/** `POST /api/v1/me/account`: a guest becomes a normal account, keeping its trips. */
export interface UpgradeGuestRequest {
  email: string;
  password: string;
  firstName: string;
  lastName: string;
}

/**
 * `POST /api/v1/me/claim-guest`: after signing in to an existing account on a phone that bought as
 * a guest, its trips move to that account. The guest's access token proves the phone holds it.
 */
export interface ClaimGuestRequest {
  guestAccessToken: string;
}

/** `POST /api/v1/auth/login` */
export interface PasswordLoginRequest {
  email: string;
  password: string;
  client: AuthClient;
  /** The Turnstile answer, asked for (403 `CAPTCHA_REQUIRED`) after a few wrong passwords (ADR-354). */
  captchaToken?: string;
}

/**
 * `POST /api/v1/auth/otp/request` (sign in with a code) and
 * `POST /api/v1/me/contact-verification/request` (verify a contact of the signed-in user).
 * `destination` is a phone number for sms/whatsapp, or an e-mail for the email channel.
 */
export interface OtpRequest {
  channel: OtpChannel;
  destination: string;
}

export interface OtpChallengeResponse {
  challengeId: string;
  channel: OtpChannel;
  /** Masked destination for display, e.g. `+58 *** ***4567`. */
  destinationHint: string;
  expiresAt: string;
  /** Earliest time another code may be requested for the same destination. */
  resendAvailableAt: string;
}

/** `POST /api/v1/auth/otp/verify` — signs in, creating a passenger account on first use. */
export interface OtpVerifyRequest {
  challengeId: string;
  code: string;
  client: AuthClient;
  /** True when the screen told the person that continuing accepts the Terms and Privacy Policy. */
  acceptTerms?: boolean;
}

/** `POST /api/v1/me/contact-verification/confirm` */
export interface ContactVerificationConfirmRequest {
  challengeId: string;
  code: string;
}

/**
 * `POST /api/v1/auth/password/forgot` — e-mails a code to choose a new password. The answer looks
 * the same whether or not an account has that e-mail, so it never reveals who is registered.
 */
export interface PasswordForgotRequest {
  email: string;
}

/**
 * `POST /api/v1/auth/password/reset` — the code from that e-mail and the new password. Signs in,
 * and signs out every other session of the account.
 */
export interface PasswordResetRequest {
  challengeId: string;
  code: string;
  password: string;
  client: AuthClient;
}

/** `POST /api/v1/auth/refresh` */
export interface RefreshRequest {
  refreshToken: string;
}

/** `PATCH /api/v1/me` */
export interface UpdateProfileRequest {
  firstName?: string;
  lastName?: string;
}

/**
 * `PUT /api/v1/me/password` — changes the password. `currentPassword` is required when the
 * account already has one; accounts that signed in with a code can set their first without it.
 * Signs out every other session.
 */
export interface ChangePasswordRequest {
  currentPassword?: string;
  newPassword: string;
}

/** A device or browser signed in to the account (`GET /api/v1/me/sessions`). */
export interface AccountSession {
  id: string;
  client: AuthClient;
  /** Raw `User-Agent`, if the client sent one. */
  userAgent: string | null;
  ip: string | null;
  createdAt: string;
  lastUsedAt: string;
  /** The one making this request. */
  current: boolean;
}

/** `GET /api/v1/me/sessions` */
export interface AccountSessionsResponse {
  hasPassword: boolean;
  sessions: AccountSession[];
}

/** `GET /api/v1/me/mfa`: two-step verification of the account (ADR-352). */
export interface MfaStatus {
  /** False when the server has no encryption key for the secrets: nobody can turn it on. */
  available: boolean;
  enabled: boolean;
  enabledAt: string | null;
  /** Unused recovery codes left (0 when it is off). */
  recoveryCodesLeft: number;
}

/** `POST /api/v1/me/mfa/setup`: the secret to scan or type into an authenticator app. */
export interface MfaSetupResponse {
  /** Base32, for typing in by hand. */
  secret: string;
  /** `otpauth://totp/...`, to draw as a QR code. */
  otpauthUrl: string;
}

/** `POST /api/v1/me/mfa/enable` and `/me/mfa/recovery-codes`: shown once, only their hash is kept. */
export interface MfaRecoveryCodesResponse {
  recoveryCodes: string[];
}

/** `POST /api/v1/me/mfa/verify`, `/enable`, `/disable`, `/recovery-codes`: a 6-digit code (or a recovery code). */
export interface MfaCodeRequest {
  code: string;
}

/** One passkey of the account, as the person sees it (ADR-355). */
export interface PasskeyView {
  id: string;
  name: string;
  createdAt: string;
  lastUsedAt: string | null;
}

/** `GET /api/v1/me/passkeys` */
export interface PasskeysResponse {
  /** False when the server has no site address configured for passkeys. */
  available: boolean;
  passkeys: PasskeyView[];
}

/**
 * `POST /api/v1/me/passkeys/options` and `POST /api/v1/auth/passkey/options`: what the browser's
 * `navigator.credentials` needs (the WebAuthn JSON form), and the id to send back with the answer.
 */
export interface PasskeyOptionsResponse {
  challengeId: string;
  /** `PublicKeyCredentialCreationOptionsJSON` or `PublicKeyCredentialRequestOptionsJSON`. */
  options: Record<string, unknown>;
}

/** `POST /api/v1/me/passkeys`: the browser's answer to the creation options. */
export interface PasskeyRegisterRequest {
  challengeId: string;
  response: Record<string, unknown>;
  name?: string;
}

/** `POST /api/v1/auth/passkey/verify`: the browser's answer to the sign-in options. */
export interface PasskeyLoginRequest {
  challengeId: string;
  response: Record<string, unknown>;
  client: AuthClient;
}

/** `GET/PUT /api/v1/admin/staff-security`: whether platform staff must use two-step verification (ADR-369). */
export interface StaffSecuritySettings {
  /** When on, staff without two-step verification can only turn it on. Off by default. */
  mfaRequired: boolean;
  /** False when the server has no `MFA_ENCRYPTION_KEY`: it cannot be required. */
  mfaAvailable: boolean;
  /** Staff accounts that already have it on, and how many staff accounts there are. */
  staffWithMfa: number;
  staffTotal: number;
}

export interface StaffSecurityRequest {
  mfaRequired: boolean;
}
