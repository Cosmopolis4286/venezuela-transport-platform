import { Injectable, Logger } from '@nestjs/common';
import { AppConfigService } from '../../config/app-config.service.js';

const VERIFY_URL = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';

/**
 * Cloudflare Turnstile (ADR-354): proves a person is behind a sign-in once wrong passwords start
 * piling up. Off while `TURNSTILE_SECRET_KEY` is empty. It fails open if Cloudflare cannot be
 * reached, so an outage there never locks people out (the attempt limit still applies).
 */
@Injectable()
export class CaptchaService {
  private readonly logger = new Logger(CaptchaService.name);

  constructor(private readonly config: AppConfigService) {}

  get enabled(): boolean {
    return this.config.get('TURNSTILE_SECRET_KEY') !== '';
  }

  async verify(token: string | undefined, ip: string | null | undefined): Promise<boolean> {
    if (!this.enabled) return true;
    if (!token) return false;
    try {
      const body = new URLSearchParams({
        secret: this.config.get('TURNSTILE_SECRET_KEY'),
        response: token,
      });
      if (ip) body.set('remoteip', ip);
      const response = await fetch(VERIFY_URL, {
        method: 'POST',
        body,
        signal: AbortSignal.timeout(3000),
      });
      if (!response.ok) return true;
      const answer = (await response.json()) as { success?: boolean };
      return answer.success === true;
    } catch (error) {
      this.logger.warn(`Captcha check skipped: ${(error as Error).message}`);
      return true;
    }
  }
}
