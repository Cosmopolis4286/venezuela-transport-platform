import { todayInVenezuela, type RouteScope, type StopSummary } from '@vtp/shared-types';
import { createContext, useContext, useMemo, useState, type ReactNode } from 'react';

interface SearchState {
  from: StopSummary | null;
  to: StopSummary | null;
  /** Local date, `YYYY-MM-DD`. */
  date: string;
  /** Long trips between cities, or the short buses of the passenger's zone (ADR-028). */
  scope: RouteScope;
  setScope: (scope: RouteScope) => void;
  setStop: (field: 'from' | 'to', stop: StopSummary) => void;
  setDate: (date: string) => void;
  swap: () => void;
}

const SearchContext = createContext<SearchState | null>(null);

/** The trip being searched, shared by the search, stop picker and results screens. */
export function SearchProvider({ children }: { children: ReactNode }) {
  const [from, setFrom] = useState<StopSummary | null>(null);
  const [to, setTo] = useState<StopSummary | null>(null);
  const [date, setDate] = useState(() => todayInVenezuela());
  const [scope, setScope] = useState<RouteScope>('interurban');
  const value = useMemo<SearchState>(
    () => ({
      from,
      to,
      date,
      scope,
      setScope,
      setStop: (field, stop) => (field === 'from' ? setFrom(stop) : setTo(stop)),
      setDate,
      swap: () => {
        setFrom(to);
        setTo(from);
      },
    }),
    [from, to, date, scope],
  );
  return <SearchContext.Provider value={value}>{children}</SearchContext.Provider>;
}

export function useSearch(): SearchState {
  const value = useContext(SearchContext);
  if (!value) throw new Error('useSearch must be used inside <SearchProvider>');
  return value;
}
