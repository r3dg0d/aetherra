import { ProviderError } from "./types";
import { recordFailure, recordSuccess, getBackoffUntil } from "./registry";

export interface FetchJsonOptions {
  provider: string;
  timeoutMs?: number;
  headers?: Record<string, string>;
  retries?: number;
  method?: string;
  body?: string;
  rateLimitDelayHeader?: string;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const imfDate = /^[A-Za-z]{3}, \d{2} [A-Za-z]{3} \d{4} \d{2}:\d{2}:\d{2} GMT$/;
const rfc850Date = /^[A-Za-z]+, \d{2}-[A-Za-z]{3}-\d{2} \d{2}:\d{2}:\d{2} GMT$/;
const asctimeDate = /^[A-Za-z]{3} [A-Za-z]{3} [ \d]\d \d{2}:\d{2}:\d{2} \d{4}$/;

function retryAfterSeconds(value: string | null, now: number): number | undefined {
  const header = value?.trim();
  if (!header) return undefined;
  if (/^\d+$/.test(header)) {
    const seconds = Number(header);
    if (Number.isFinite(new Date(now + seconds * 1000).getTime())) return seconds;
  } else if (imfDate.test(header) || rfc850Date.test(header) || asctimeDate.test(header)) {
    const date = Date.parse(asctimeDate.test(header) ? `${header} GMT` : header);
    if (Number.isFinite(date)) return Math.max(0, Math.ceil((date - now) / 1000));
  }
  return undefined;
}

/**
 * Server-side JSON fetch with timeout, bounded retries with jittered exponential backoff,
 * Retry-After handling and per-provider circuit breaking via the registry.
 */
export async function fetchJson<T>(
  url: string, opts: FetchJsonOptions, decode?: (payload: unknown) => T,
): Promise<T> {
  const retries = opts.retries ?? 2;
  let lastErr: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    const now = Date.now();
    const until = getBackoffUntil(opts.provider);
    if (until && until > now) {
      throw new ProviderError(`backing off until ${new Date(until).toISOString()}`, opts.provider, 429, Math.ceil((until - now) / 1000));
    }
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), opts.timeoutMs ?? 15000);
    try {
      const res = await fetch(url, {
        method: opts.method ?? "GET",
        body: opts.body,
        headers: { "User-Agent": "AETHERRA/0.1 (+https://github.com/; educational visualization)", Accept: "application/json", ...opts.headers },
        signal: ctrl.signal,
        cache: "no-store",
      });
      if (!res.ok) {
        // Error bodies are unused. Release them before waiting or returning.
        void res.body?.cancel().catch(() => {});
        const responseTime = Date.now();
        let retry = retryAfterSeconds(res.headers.get("retry-after"), responseTime);
        if (res.status === 429 && opts.rateLimitDelayHeader) {
          const delay = res.headers.get(opts.rateLimitDelayHeader)?.trim();
          if (delay && /^\d+$/.test(delay)) {
            const seconds = retryAfterSeconds(delay, responseTime);
            if (seconds !== undefined) retry = Math.max(retry ?? 0, seconds);
          }
        }
        retry = res.status === 429 || res.status === 503
          ? retry ?? Math.min(3600, 30 * 2 ** attempt) : undefined;
        throw new ProviderError(`HTTP ${res.status}`, opts.provider, res.status, retry);
      }
      const payload: unknown = await res.json();
      const json = decode ? decode(payload) : payload as T;
      recordSuccess(opts.provider);
      return json;
    } catch (e) {
      lastErr = e;
      if (e instanceof ProviderError && (e.status === 429 || e.status === 503 || (e.status && e.status >= 400 && e.status < 500))) break;
    } finally {
      clearTimeout(t);
    }
    if (attempt < retries) await sleep(500 * 2 ** attempt + Math.random() * 250);
  }
  const msg = lastErr instanceof Error ? lastErr.message : String(lastErr);
  recordFailure(opts.provider, msg, lastErr instanceof ProviderError ? lastErr.retryAfterSeconds : undefined);
  throw lastErr instanceof ProviderError ? lastErr : new ProviderError(msg, opts.provider);
}
