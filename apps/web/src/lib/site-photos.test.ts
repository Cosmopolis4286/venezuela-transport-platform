import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { cityPhoto } from './city-photos';
import { SITE_PHOTOS, sitePhoto } from './site-photos';

const root = join(import.meta.dirname, '..', '..');

describe('site photos', () => {
  it('every photo the site names exists in public/fotos and is a real, reasonably small JPEG', () => {
    for (const name of SITE_PHOTOS) {
      const file = join(root, 'public', sitePhoto(name));
      expect(existsSync(file), file).toBe(true);
      const bytes = readFileSync(file);
      expect(bytes.subarray(0, 2).toString('hex'), name).toBe('ffd8');
      expect(statSync(file).size, name).toBeLessThan(400_000);
    }
  });

  it('there are no strays: every file in public/fotos is listed', () => {
    const files = readdirSync(join(root, 'public', 'fotos')).map((f) => f.replace(/\.jpg$/, ''));
    expect(files.sort()).toEqual([...SITE_PHOTOS].sort());
  });

  it('a city has our photo unless the admin set one; an unknown city gets a generic one', () => {
    expect(cityPhoto('Mérida', null)).toBe('/fotos/merida.jpg');
    expect(cityPhoto('Caracas', 'https://cdn.example.com/c.jpg')).toBe(
      'https://cdn.example.com/c.jpg',
    );
    expect(cityPhoto('Tucupita', undefined)).toBe('/fotos/caracas.jpg');
  });

  it('no page loads a photo from Pexels any more', () => {
    const offenders: string[] = [];
    const walk = (dir: string) => {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const path = join(dir, entry.name);
        if (entry.isDirectory()) walk(path);
        else if (/\.(ts|tsx)$/.test(entry.name) && !entry.name.endsWith('.test.ts')) {
          if (/https:\/\/images\.pexels\.com/.test(readFileSync(path, 'utf8')))
            offenders.push(path);
        }
      }
    };
    walk(join(root, 'src'));
    expect(offenders).toEqual([]);
  });
});
