import { useAuth } from '@vtp/mobile-core';
import { useState } from 'react';

/**
 * History lists: the API returns the newest `pageSize`; `loadMore` asks for the page before the last
 * one shown (`?before=`, the item's creation time from `cursorOf`). `reset` forgets the older pages, for pull-to-refresh.
 */
export function useOlder<T>(
  path: string,
  first: T[] | undefined,
  pageSize: number,
  cursorOf: (item: T) => string,
) {
  const { api } = useAuth();
  const [older, setOlder] = useState<T[]>([]);
  const [exhausted, setExhausted] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const items = [...(first ?? []), ...older];

  async function loadMore() {
    const last = items.at(-1);
    if (!last) return;
    setLoading(true);
    setError(null);
    try {
      const page = await api.request<T[]>(
        `${path}?before=${encodeURIComponent(cursorOf(last))}&limit=${pageSize}`,
      );
      setOlder((current) => [...current, ...page]);
      if (page.length < pageSize) setExhausted(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }

  return {
    items,
    canLoadMore: !exhausted && (first?.length ?? 0) >= pageSize,
    loading,
    error,
    loadMore,
    reset: () => {
      setOlder([]);
      setExhausted(false);
    },
  };
}
