import { useCallback, useEffect, useRef, useState } from "react";

interface CacheEntry<T> {
  data: T;
  updatedAt: number;
}

export interface UseQueryOptions {
  /** Kunci cache in-memory opsional untuk stale-while-revalidate & deduplikasi request. */
  key?: string;
  /** Lama data dianggap segar (ms) sebelum refetch otomatis saat mount/ubah deps. Default: 0 (selalu refetch di latar belakang). */
  staleTimeMs?: number;
}

const queryCache = new Map<string, CacheEntry<unknown>>();
const inflightRequests = new Map<string, Promise<unknown>>();

/** Bersihkan seluruh cache query in-memory (dipanggil saat logout / sesi kedaluwarsa). */
export function clearQueryCache(prefix?: string) {
  if (!prefix) {
    queryCache.clear();
    inflightRequests.clear();
    return;
  }
  for (const key of queryCache.keys()) {
    if (key.startsWith(prefix)) queryCache.delete(key);
  }
  for (const key of inflightRequests.keys()) {
    if (key.startsWith(prefix)) inflightRequests.delete(key);
  }
}

/** Pembungkus kecil untuk memuat data: { data, error, loading, reload }, dengan cache & deduplikasi opsional. */
export function useQuery<T>(fn: () => Promise<T>, deps: unknown[], options?: UseQueryOptions) {
  const key = options?.key;
  const staleTimeMs = options?.staleTimeMs ?? 0;

  const getCached = () => (key ? (queryCache.get(key) as CacheEntry<T> | undefined) : undefined);

  const [data, setData] = useState<T | null>(() => getCached()?.data ?? null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState<boolean>(() => !getCached());
  const seq = useRef(0);
  const fnRef = useRef(fn);
  fnRef.current = fn;

  // eslint-disable-next-line react-hooks/exhaustive-deps
  const load = useCallback(async (force = true) => {
    const id = ++seq.current;
    const cached = key ? (queryCache.get(key) as CacheEntry<T> | undefined) : undefined;

    if (!force && cached && staleTimeMs > 0 && Date.now() - cached.updatedAt < staleTimeMs) {
      setData(cached.data);
      setError(null);
      setLoading(false);
      return;
    }

    try {
      let promise: Promise<T>;
      if (key) {
        const existing = inflightRequests.get(key) as Promise<T> | undefined;
        if (existing) {
          promise = existing;
        } else {
          promise = fnRef.current().finally(() => {
            inflightRequests.delete(key);
          });
          inflightRequests.set(key, promise);
        }
      } else {
        promise = fnRef.current();
      }

      const r = await promise;
      if (key) {
        queryCache.set(key, { data: r, updatedAt: Date.now() });
      }
      if (id === seq.current) {
        setData(r);
        setError(null);
      }
    } catch (e) {
      if (id === seq.current) setError(e instanceof Error ? e.message : String(e));
    } finally {
      if (id === seq.current) setLoading(false);
    }
  }, [key, staleTimeMs, ...deps]);

  useEffect(() => {
    const cached = key ? (queryCache.get(key) as CacheEntry<T> | undefined) : undefined;
    if (cached) {
      setData(cached.data);
      setLoading(false);
      if (staleTimeMs > 0 && Date.now() - cached.updatedAt < staleTimeMs) {
        setError(null);
        return;
      }
      void load(true);
    } else {
      setLoading(true);
      void load(true);
    }
  }, [load, key, staleTimeMs]);

  const reload = useCallback(() => load(true), [load]);
  return { data, error, loading, reload };
}
