import { parseLastStretch } from './last-stretch';
const id = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;

describe('parseLastStretch', () => {
  it('reads a saved stretch', () => {
    const text = JSON.stringify({ areaId: id(1), from: id(2), to: id(3), mode: 'car', seats: '2' });
    expect(parseLastStretch(text)).toEqual({
      areaId: id(1),
      from: id(2),
      to: id(3),
      mode: 'car',
      seats: '2',
    });
  });

  it('ignores anything damaged or unexpected', () => {
    expect(parseLastStretch(null)).toBeNull();
    expect(parseLastStretch('{oops')).toBeNull();
    expect(
      parseLastStretch(JSON.stringify({ areaId: 'x', from: id(2), to: id(3), mode: 'car' })),
    ).toBeNull();
    expect(
      parseLastStretch(JSON.stringify({ areaId: id(1), from: id(2), to: id(3), mode: 'bus' })),
    ).toBeNull();
  });
});
