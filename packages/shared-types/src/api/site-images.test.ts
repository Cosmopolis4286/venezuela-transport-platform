import { describe, expect, it } from 'vitest';
import { httpsImageUrl, pickImage } from './site.js';

describe('httpsImageUrl', () => {
  it('accepts plain https addresses', () => {
    expect(httpsImageUrl(' https://images.example.com/a.jpg?w=1 ')).toBe(
      'https://images.example.com/a.jpg?w=1',
    );
  });

  it('rejects other schemes and characters that could break out of CSS or HTML', () => {
    for (const bad of [
      'http://a.com/x.jpg',
      'javascript:alert(1)',
      'https://a.com/x y.jpg',
      'https://a.com/x.jpg)',
      'https://a.com/"x',
      '',
      null,
      undefined,
    ]) {
      expect(httpsImageUrl(bad)).toBeNull();
    }
  });
});

describe('pickImage', () => {
  it('prefers the language and falls back to Spanish', () => {
    const content = {
      es: { image: 'https://a.com/es.jpg' },
      en: { image: 'https://a.com/en.jpg' },
    };
    expect(pickImage(content, 'en')).toBe('https://a.com/en.jpg');
    expect(pickImage(content, 'pt-BR')).toBe('https://a.com/es.jpg');
    expect(pickImage({}, 'es')).toBeNull();
  });
});
