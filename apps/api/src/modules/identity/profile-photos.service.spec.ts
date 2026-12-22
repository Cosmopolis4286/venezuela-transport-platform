import { vi } from 'vitest';
import { detectDocumentType } from '../../storage/file-type.js';
import { ProfilePhotosService } from './profile-photos.service.js';
import type { AppConfigService } from '../../config/app-config.service.js';
import type { DatabaseService } from '../../database/database.service.js';
import type { FileStorage } from '../../storage/file-storage.js';
import type { AuditService } from '../audit/audit.service.js';
import type { UsersService } from './users.service.js';

describe('ProfilePhotosService', () => {
  const config = { get: vi.fn().mockReturnValue(1024) } as unknown as AppConfigService;
  const service = new ProfilePhotosService(
    {} as DatabaseService,
    {} as UsersService,
    {} as AuditService,
    config,
    {} as FileStorage,
  );

  it('requires a file', async () => {
    await expect(service.upload('user-id', undefined)).rejects.toThrow(
      'Adjunta una foto JPG o PNG válida.',
    );
  });

  it('rejects files over the configured limit before storing them', async () => {
    await expect(
      service.upload('user-id', { buffer: Buffer.alloc(1025), size: 1025 }),
    ).rejects.toThrow('La foto supera el tamaño permitido.');
  });

  // The browser-provided MIME type and extension are untrusted; inspect the actual bytes.
  it('validates the actual file signature instead of trusting its extension', async () => {
    await expect(
      service.upload('user-id', { buffer: Buffer.from('not an image'), size: 13 }),
    ).rejects.toThrow('Adjunta una foto JPG o PNG válida.');
  });

  it('recognizes JPEG and PNG from their signatures', () => {
    expect(detectDocumentType(Buffer.from([0xff, 0xd8, 0xff, 0x00]))).toBe('image/jpeg');
    expect(detectDocumentType(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))).toBe(
      'image/png',
    );
  });
});
