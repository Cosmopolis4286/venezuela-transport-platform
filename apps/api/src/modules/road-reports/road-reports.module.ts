import { Module } from '@nestjs/common';
import { MulterModule } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import { AppConfigService } from '../../config/app-config.service.js';
import { AuditModule } from '../audit/audit.module.js';
import { IdentityModule } from '../identity/identity.module.js';
import { AdminRoadReportsController, RoadReportsController } from './road-reports.controller.js';
import { RoadReportsService } from './road-reports.service.js';

/** Reports about the state of the road and the service, with moderation (ADR-128). */
@Module({
  imports: [
    IdentityModule,
    AuditModule,
    MulterModule.registerAsync({
      inject: [AppConfigService],
      // The photo is held in memory only until validated and written to FileStorage.
      useFactory: (config: AppConfigService) => ({
        storage: memoryStorage(),
        limits: { fileSize: config.get('FILE_UPLOAD_MAX_BYTES'), files: 1, fields: 5, parts: 6 },
      }),
    }),
  ],
  controllers: [RoadReportsController, AdminRoadReportsController],
  providers: [RoadReportsService],
})
export class RoadReportsModule {}
