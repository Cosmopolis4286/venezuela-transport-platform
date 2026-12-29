import { Module } from '@nestjs/common';
import { MulterModule } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import { APP_GUARD } from '@nestjs/core';
import { AppConfigService } from '../../config/app-config.service.js';
import { ProfilePhotosController } from './profile-photos.controller.js';
import { ProfilePhotosService } from './profile-photos.service.js';
import { MAILER, type Mailer } from '../../mail/mailer.js';
import { AuditModule } from '../audit/audit.module.js';
import { AccountDeletionService } from './account-deletion.service.js';
import { AuthController } from './auth.controller.js';
import { AuthGuard } from './auth.guard.js';
import { AuthService } from './auth.service.js';
import { CaptchaService } from './captcha.service.js';
import { GuestService } from './guest.service.js';
import { TokenService } from './crypto/token.service.js';
import { MeController } from './me.controller.js';
import { PasskeysController } from './passkeys.controller.js';
import { StaffMfaPolicyService } from './staff-mfa-policy.service.js';
import { StaffSecurityController } from './staff-security.controller.js';
import { PasskeysService } from './passkeys.service.js';
import { MfaController } from './mfa.controller.js';
import { MfaService } from './mfa.service.js';
import { ConsoleOtpSender, DisabledOtpSender, OTP_SENDER } from './otp/otp-sender.js';
import { EmailOtpSender } from './otp/email-otp-sender.js';
import { OtpService } from './otp/otp.service.js';
import { SessionsService } from './sessions.service.js';
import { UsersService } from './users.service.js';

/** Users, sessions and sign-in. Exports UsersService/SessionsService for other modules. */
@Module({
  imports: [
    AuditModule,
    MulterModule.registerAsync({
      inject: [AppConfigService],
      useFactory: (config: AppConfigService) => ({
        storage: memoryStorage(),
        limits: { fileSize: config.get('FILE_UPLOAD_MAX_BYTES'), files: 1, fields: 2, parts: 3 },
      }),
    }),
  ],
  controllers: [
    AuthController,
    MeController,
    MfaController,
    PasskeysController,
    StaffSecurityController,
    ProfilePhotosController,
  ],
  providers: [
    AccountDeletionService,
    AuthService,
    CaptchaService,
    MfaService,
    PasskeysService,
    StaffMfaPolicyService,
    GuestService,
    UsersService,
    ProfilePhotosService,
    SessionsService,
    OtpService,
    TokenService,
    {
      provide: OTP_SENDER,
      inject: [AppConfigService, MAILER],
      useFactory: (config: AppConfigService, mailer: Mailer) => {
        switch (config.get('OTP_DELIVERY')) {
          case 'console':
            return new ConsoleOtpSender();
          case 'email':
            return new EmailOtpSender(mailer);
          default:
            return new DisabledOtpSender();
        }
      },
    },
    { provide: APP_GUARD, useClass: AuthGuard },
  ],
  exports: [UsersService, SessionsService, TokenService, AccountDeletionService],
})
export class IdentityModule {}
