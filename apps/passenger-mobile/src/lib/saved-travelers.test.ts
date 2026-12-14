import {
  MAX_SAVED_TRAVELERS,
  parseSavedTravelers,
  rememberTravelers,
  travelersToOffer,
  type SavedTraveler,
} from './saved-travelers';

const ana: SavedTraveler = {
  firstName: 'Ana',
  lastName: 'Pérez',
  documentType: 'V',
  documentNumber: '12345678',
};

describe('rememberTravelers', () => {
  it('puts the latest first and keeps one entry per document', () => {
    const luis = { ...ana, firstName: 'Luis', documentNumber: '999999' };
    const list = rememberTravelers([ana], [luis, { ...ana, firstName: 'Ana María' }]);
    expect(list.map((p) => p.firstName)).toEqual(['Ana María', 'Luis']);
  });

  it('ignores incomplete people and caps the list', () => {
    expect(rememberTravelers([], [{ ...ana, documentNumber: '12' }])).toEqual([]);
    const many = Array.from({ length: 9 }, (_, i) => ({ ...ana, documentNumber: `1000${i}` }));
    expect(rememberTravelers([], many)).toHaveLength(MAX_SAVED_TRAVELERS);
  });
});

describe('travelersToOffer', () => {
  it('hides the people already in the form', () => {
    const luis = { ...ana, documentNumber: '999999' };
    expect(
      travelersToOffer([ana, luis], [{ documentType: 'V', documentNumber: '12345678' }]),
    ).toEqual([luis]);
  });
});

describe('parseSavedTravelers', () => {
  it('reads valid people and ignores garbage', () => {
    expect(parseSavedTravelers(JSON.stringify([ana, { firstName: 1 }, null]))).toEqual([ana]);
    expect(parseSavedTravelers('no json')).toEqual([]);
    expect(parseSavedTravelers(null)).toEqual([]);
  });
});
