/** The last stretch the passenger asked for, so the next request starts filled in. */
export interface LastStretch {
  areaId: string;
  from: string;
  to: string;
  mode: 'car' | 'motorcycle';
  seats: '1' | '2' | '3' | '4';
}

const isId = (v: unknown): v is string => typeof v === 'string' && /^[0-9a-f-]{36}$/i.test(v);

export function parseLastStretch(text: string | null): LastStretch | null {
  if (!text) return null;
  try {
    const v = JSON.parse(text) as Partial<LastStretch>;
    if (!isId(v.areaId) || !isId(v.from) || !isId(v.to)) return null;
    if (v.mode !== 'car' && v.mode !== 'motorcycle') return null;
    const seats = v.seats && ['1', '2', '3', '4'].includes(v.seats) ? v.seats : '1';
    return { areaId: v.areaId, from: v.from, to: v.to, mode: v.mode, seats };
  } catch {
    return null;
  }
}
