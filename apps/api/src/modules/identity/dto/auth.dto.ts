import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  AUTH_CLIENTS,
  OTP_CHANNELS,
  type AcceptTermsRequest,
  type ChangePasswordRequest,
  type AuthClient,
  type ContactVerificationConfirmRequest,
  type OtpChannel,
  type OtpRequest,
  type OtpVerifyRequest,
  type PasswordForgotRequest,
  type PasswordLoginRequest,
  type PasswordResetRequest,
  type RefreshRequest,
  type RegisterRequest,
  type UpdateProfileRequest,
  type ClaimGuestRequest,
  type PasskeyLoginRequest,
  type PasskeyRegisterRequest,
  type MfaCodeRequest,
  type GuestRequest,
  type UpgradeGuestRequest,
} from '@vtp/shared-types';
import {
  Equals,
  IsBoolean,
  IsEmail,
  IsIn,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Matches,
  MaxLength,
} from 'class-validator';

/** NIST SP 800-63B: length over composition rules. Upper bound keeps hashing cost bounded. */
const PASSWORD_MIN = 10;
const PASSWORD_MAX = 128;

export class RegisterDto implements RegisterRequest {
  @ApiProperty({ example: 'maria@example.com' })
  @IsEmail()
  @MaxLength(254)
  email!: string;

  @ApiProperty({ minLength: PASSWORD_MIN, maxLength: PASSWORD_MAX })
  @IsString()
  @Length(PASSWORD_MIN, PASSWORD_MAX)
  password!: string;

  @ApiProperty({ example: 'María' })
  @IsString()
  @Length(1, 80)
  firstName!: string;

  @ApiProperty({ example: 'Pérez' })
  @IsString()
  @Length(1, 80)
  lastName!: string;

  @ApiProperty({ enum: AUTH_CLIENTS })
  @IsIn(AUTH_CLIENTS)
  client!: AuthClient;

  @ApiProperty({ enum: [true], description: 'Accepts the current Terms and Privacy Policy' })
  @Equals(true, { message: 'Accept the Terms and the Privacy Policy to create an account' })
  acceptTerms!: true;
}

export class PasswordLoginDto implements PasswordLoginRequest {
  @ApiProperty({ example: 'maria@example.com' })
  @IsString()
  @MaxLength(254)
  email!: string;

  @ApiProperty()
  @IsString()
  @MaxLength(PASSWORD_MAX)
  password!: string;

  @ApiProperty({ enum: AUTH_CLIENTS })
  @IsIn(AUTH_CLIENTS)
  client!: AuthClient;

  @ApiPropertyOptional({
    description: 'Cloudflare Turnstile answer, after several wrong passwords',
  })
  @IsOptional()
  @IsString()
  @MaxLength(4096)
  captchaToken?: string;
}

export class OtpRequestDto implements OtpRequest {
  @ApiProperty({ enum: OTP_CHANNELS })
  @IsIn(OTP_CHANNELS)
  channel!: OtpChannel;

  @ApiProperty({ example: '0412-1234567', description: 'Phone (sms/whatsapp) or e-mail (email)' })
  @IsString()
  @Length(3, 254)
  destination!: string;
}

export class OtpVerifyDto implements OtpVerifyRequest {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  challengeId!: string;

  @ApiProperty({ example: '123456' })
  @Matches(/^\d{6}$/, { message: 'code must be 6 digits' })
  code!: string;

  @ApiProperty({ enum: AUTH_CLIENTS })
  @IsIn(AUTH_CLIENTS)
  client!: AuthClient;

  @ApiPropertyOptional({ description: 'Continuing accepts the current Terms and Privacy Policy' })
  @IsOptional()
  @IsBoolean()
  acceptTerms?: boolean;
}

export class ContactVerificationConfirmDto implements ContactVerificationConfirmRequest {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  challengeId!: string;

  @ApiProperty({ example: '123456' })
  @Matches(/^\d{6}$/, { message: 'code must be 6 digits' })
  code!: string;
}

export class RefreshDto implements RefreshRequest {
  @ApiProperty()
  @IsString()
  @MaxLength(200)
  refreshToken!: string;
}

export class UpdateProfileDto implements UpdateProfileRequest {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @Length(1, 80)
  firstName?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @Length(1, 80)
  lastName?: string;
}

export class ChangePasswordDto implements ChangePasswordRequest {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(PASSWORD_MAX)
  currentPassword?: string;

  @ApiProperty({ minLength: PASSWORD_MIN, maxLength: PASSWORD_MAX })
  @IsString()
  @Length(PASSWORD_MIN, PASSWORD_MAX)
  newPassword!: string;
}

export class PasswordForgotDto implements PasswordForgotRequest {
  @ApiProperty({ example: 'maria@example.com' })
  @IsString()
  @MaxLength(254)
  email!: string;
}

export class PasswordResetDto implements PasswordResetRequest {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  challengeId!: string;

  @ApiProperty({ example: '123456' })
  @Matches(/^\d{6}$/, { message: 'code must be 6 digits' })
  code!: string;

  @ApiProperty({ minLength: PASSWORD_MIN, maxLength: PASSWORD_MAX })
  @IsString()
  @Length(PASSWORD_MIN, PASSWORD_MAX)
  password!: string;

  @ApiProperty({ enum: AUTH_CLIENTS })
  @IsIn(AUTH_CLIENTS)
  client!: AuthClient;
}

export class AcceptTermsDto implements AcceptTermsRequest {
  @ApiProperty({ example: '2026-11-13', description: 'Must be the current LEGAL_VERSION' })
  @IsString()
  @MaxLength(20)
  version!: string;
}

export class GuestDto implements GuestRequest {
  @ApiProperty({
    enum: ['passenger', 'web'],
    description: 'The passenger app and the public web buy as a guest (the transport app does not)',
  })
  @IsIn(['passenger', 'web'])
  client!: AuthClient;

  @ApiProperty({ enum: [true], description: 'Accepts the current Terms and Privacy Policy' })
  @Equals(true, { message: 'Accept the Terms and the Privacy Policy to continue' })
  acceptTerms!: true;
}

export class UpgradeGuestDto implements UpgradeGuestRequest {
  @ApiProperty({ example: 'maria@example.com' })
  @IsEmail()
  @MaxLength(254)
  email!: string;

  @ApiProperty({ minLength: PASSWORD_MIN, maxLength: PASSWORD_MAX })
  @IsString()
  @Length(PASSWORD_MIN, PASSWORD_MAX)
  password!: string;

  @ApiProperty({ example: 'María' })
  @IsString()
  @Length(1, 80)
  firstName!: string;

  @ApiProperty({ example: 'Pérez' })
  @IsString()
  @Length(1, 80)
  lastName!: string;
}

export class ClaimGuestDto implements ClaimGuestRequest {
  @ApiProperty({ description: "The guest's access token, kept on the phone that bought" })
  @IsString()
  @Length(10, 500)
  guestAccessToken!: string;
}

export class MfaCodeDto implements MfaCodeRequest {
  @ApiProperty({
    example: '123456',
    description: 'The 6-digit code, or a recovery code (xxxxx-xxxxx-xxxxx-xxxxx)',
  })
  @IsString()
  @Length(6, 23)
  code!: string;
}

export class PasskeyRegisterDto implements PasskeyRegisterRequest {
  @ApiProperty()
  @IsUUID()
  challengeId!: string;

  @ApiProperty({ description: 'The browser answer (WebAuthn JSON)' })
  @IsObject()
  response!: Record<string, unknown>;

  @ApiPropertyOptional({ maxLength: 60 })
  @IsOptional()
  @IsString()
  @MaxLength(60)
  name?: string;
}

export class PasskeyLoginDto implements PasskeyLoginRequest {
  @ApiProperty()
  @IsUUID()
  challengeId!: string;

  @ApiProperty({ description: 'The browser answer (WebAuthn JSON)' })
  @IsObject()
  response!: Record<string, unknown>;

  @ApiProperty({ enum: AUTH_CLIENTS })
  @IsIn(AUTH_CLIENTS)
  client!: AuthClient;
}
