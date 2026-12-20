import { useCallback, useEffect, useRef, useState } from "react";
import { friendly } from "./api";

export type Loaded<T> = { data: T | null; loading: boolean; error: string | null; reload: () => void };

/** Runs `fetcher` when `key` changes (or on reload). Stale answers from an older key are dropped. */
export function useLoad<T>(fetcher: () => Promise<T>, key: string): Loaded<T> {
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  const ref = useRef(fetcher);
  ref.current = fetcher;

  useEffect(() => {
    let live = true;
    setLoading(true);
    setError(null);
    ref
      .current()
      .then((value) => {
        if (live) setData(value);
      })
      .catch((e: unknown) => {
        if (live) {
          setData(null);
          setError(friendly(e));
        }
      })
      .finally(() => {
        if (live) setLoading(false);
      });
    return () => {
      live = false;
    };
  }, [key, tick]);

  return { data, loading, error, reload: useCallback(() => setTick((n) => n + 1), []) };
}
