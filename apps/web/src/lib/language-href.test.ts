import { describe, expect, it } from 'vitest';
import { languageCode, languageHref } from './language-href';

describe('languageHref', () => {
  it('keeps the page and the search, and changes the language segment', () => {
    expect(languageHref('en', '/es/rutas/caracas-valencia', 'dia=2026-12-25')).toBe(
      '/en/rutas/caracas-valencia?dia=2026-12-25',
    );
    expect(languageHref('pt-BR', '/es', '')).toBe('/pt-br');
    expect(languageHref('es', '/en/', '')).toBe('/es');
  });
});

describe('languageCode', () => {
  it('is the first two letters in capitals', () => {
    expect(languageCode('es')).toBe('ES');
    expect(languageCode('pt-BR')).toBe('PT');
  });
});
