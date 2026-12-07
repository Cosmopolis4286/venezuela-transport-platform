import { Module } from '@nestjs/common';
import { MulterModule } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import { AppConfigService } from '../../config/app-config.service.js';
import { AuditModule } from '../audit/audit.module.js';
import { IdentityModule } from '../identity/identity.module.js';
import { OrganizationsModule } from '../organizations/organizations.module.js';
import {
  AdminApplicationsController,
  AdminDocumentRenewalsController,
} from './admin-applications.controller.js';
import { ApplicantController } from './applicant.controller.js';
import {
  AdminApplicationExceptionsController,
  AdminDocumentExceptionRulesController,
  MyDocumentExceptionsController,
} from './document-exceptions.controller.js';
import { DocumentExceptionsService } from './document-exceptions.service.js';
import { DocumentExpiryService } from './document-expiry.service.js';
import {
  AdminDriverPhotosController,
  MyDriverPhotoController,
  OrganizationDriverPhotosController,
} from './driver-photos.controller.js';
import { DriverPhotosService } from './driver-photos.service.js';
import { OnboardingService } from './onboarding.service.js';

/** Independent drivers' applications (KYC, ADR-039): documents and platform review. */
@Module({
  imports: [
    IdentityModule,
    OrganizationsModule,
    AuditModule,
    MulterModule.registerAsync({
      inject: [AppConfigService],
      // Files are held in memory only until validated and written to FileStorage.
      useFactory: (config: AppConfigService) => ({
        storage: memoryStorage(),
        limits: { fileSize: config.get('FILE_UPLOAD_MAX_BYTES'), files: 1, fields: 5, parts: 6 },
      }),
    }),
  ],
  controllers: [
    ApplicantController,
    AdminApplicationsController,
    AdminDocumentRenewalsController,
    MyDriverPhotoController,
    AdminDriverPhotosController,
    OrganizationDriverPhotosController,
    AdminDocumentExceptionRulesController,
    AdminApplicationExceptionsController,
    MyDocumentExceptionsController,
  ],
  providers: [
    OnboardingService,
    DocumentExpiryService,
    DriverPhotosService,
    DocumentExceptionsService,
  ],
})
export class OnboardingModule {}
