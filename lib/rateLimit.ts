// Small in-memory limiter (one app instance per agency, so memory is enough).
const hits = new Map<string, number[]>();

/** Returns false once `key` has been used `max` times within `windowMs`. */
export function allow(key: string, max: number, windowMs: number): boolean {
  const now = Date.now();
  if (hits.size > 10_000) for (const [k, ts] of Array.from(hits)) if (!ts.length || now - ts[ts.length - 1] > windowMs) hits.delete(k); // drop stale keys
  const recent = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
  if (recent.length >= max) {
    hits.set(key, recent);
    return false;
  }
  recent.push(now);
  hits.set(key, recent);
  return true;
}

export function reset(key: string) {
  hits.delete(key);
}
