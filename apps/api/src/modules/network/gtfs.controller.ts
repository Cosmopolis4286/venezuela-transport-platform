import { Controller, Get, Header, StreamableFile } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Public } from '../identity/auth.decorators.js';
import { GtfsService } from './gtfs.service.js';

@ApiTags('network')
@Controller({ path: 'public', version: '1' })
export class GtfsController {
  constructor(private readonly gtfs: GtfsService) {}

  /** Public: stops, routes and timetables of the active lines in GTFS (ADR-081). */
  @Public()
  @Get('gtfs.zip')
  @Header('Content-Type', 'application/zip')
  @Header('Content-Disposition', 'attachment; filename="gtfs.zip"')
  @Header('Cache-Control', 'public, max-age=3600')
  async feed(): Promise<StreamableFile> {
    return new StreamableFile(await this.gtfs.feed());
  }
}
