import { useCallback, useEffect, useRef, useState } from "react";

export interface AsyncData<T> {
  data: T | null;
  error: string | null;
  isLoading: boolean;
  reload: () => void;
}

/**
 * Minimal load-on-deps-change hook. Plugin bundles get no query library, and
 * every panel here needs the same "fetch, show a spinner, survive an unmount
 * mid-flight, refetch on demand" shape.
 *
 * `load` is re-read from a ref each run, so an inline closure is fine —
 * `deps` alone decides when a refetch happens.
 */
export function useAsyncData<T>(
  load: () => Promise<T>,
  deps: readonly unknown[],
): AsyncData<T> {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [nonce, setNonce] = useState(0);
  const loadRef = useRef(load);
  loadRef.current = load;

  useEffect(() => {
    let cancelled = false;
    setIsLoading(true);
    setError(null);
    loadRef
      .current()
      .then((result) => {
        if (cancelled) return;
        setData(result);
        setIsLoading(false);
      })
      .catch((cause: unknown) => {
        if (cancelled) return;
        setError(cause instanceof Error ? cause.message : String(cause));
        setIsLoading(false);
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, nonce]);

  const reload = useCallback(() => setNonce((value) => value + 1), []);
  return { data, error, isLoading, reload };
}

const RELATIVE_UNITS: [limitSeconds: number, perUnit: number, label: string][] =
  [
    [60, 1, "s"],
    [3600, 60, "m"],
    [86_400, 3600, "h"],
    [2_592_000, 86_400, "d"],
  ];

/**
 * BB's own record timestamps are epoch milliseconds, but git author dates are
 * conventionally epoch seconds and the commit schema only promises a number.
 * Anything below this threshold (year ~2001 in ms) is far more likely to be a
 * seconds value than a real millisecond date, so scale it up.
 */
const SECONDS_THRESHOLD_MS = 1e12;

export function toEpochMs(timestamp: number): number {
  return timestamp < SECONDS_THRESHOLD_MS ? timestamp * 1000 : timestamp;
}

/** Compact "3h ago" style stamp; falls back to a date past ~30 days. */
export function formatRelativeTime(timestamp: number): string {
  const epochMs = toEpochMs(timestamp);
  const seconds = Math.max(0, Math.round((Date.now() - epochMs) / 1000));
  for (const [limit, perUnit, label] of RELATIVE_UNITS) {
    if (seconds < limit) {
      const value = Math.max(1, Math.floor(seconds / perUnit));
      return `${value}${label} ago`;
    }
  }
  return new Date(epochMs).toLocaleDateString();
}
