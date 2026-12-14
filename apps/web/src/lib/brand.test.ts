import { describe, expect, it } from 'vitest';
import { brandLogoSrc } from './brand';

describe('brandLogoSrc', () => {
  it('is null without a logo', () => {
    expect(brandLogoSrc({ logoPath: null })).toBeNull();
  });

  it('points at the website, keeping the version stamp', () => {
    expect(brandLogoSrc({ logoPath: '/site/brand/logo?v=1797268309528' })).toBe(
      '/marca/logo?v=1797268309528',
    );
  });

  it('never exposes the API address', () => {
    expect(brandLogoSrc({ logoPath: 'https://evil.example/x.png' })).toBe('/marca/logo');
  });
});
