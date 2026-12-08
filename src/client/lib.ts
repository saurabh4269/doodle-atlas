import { getShareData, showShareSheet } from '@devvit/web/client';
import type { ErrorResponse } from '../shared/api';

export const api = async <T>(path: string, body?: unknown): Promise<T> => {
  const init: RequestInit =
    body === undefined
      ? { method: 'GET' }
      : {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        };
  const res = await fetch(path, init);
  const data: unknown = await res.json().catch(() => null);
  if (!res.ok) {
    const err = data as ErrorResponse | null;
    throw new Error(err?.message ?? `HTTP ${res.status}`);
  }
  return data as T;
};

export const storage = {
  get(key: string): string | null {
    try {
      return window.localStorage.getItem(key);
    } catch {
      return null;
    }
  },
  set(key: string, value: string) {
    try {
      window.localStorage.setItem(key, value);
    } catch {
      // storage can be blocked inside the webview; not critical
    }
  },
};

/** Wall clock, kept outside components so event handlers stay lint-clean. */
export const clock = (): number => Date.now();

// ---------- challenges (share sheet + deeplink data) ----------
// reddit/docs/docs/guides/logged-out-users.md: showShareSheet / getShareData. Share data is
// untrusted (anyone can edit a link), so it is validated and only ever shown as "they say".

export type Challenge = { day: string; score: number; from: string | null };

export const readChallenge = (day: string): Challenge | null => {
  try {
    const raw = getShareData();
    if (!raw || raw.length > 1024) return null;
    const v = JSON.parse(raw) as { t?: unknown; d?: unknown; s?: unknown; u?: unknown };
    if (v.t !== 'dc' || v.d !== day || typeof v.s !== 'number' || !(v.s >= 0 && v.s <= 100)) return null;
    const from = typeof v.u === 'string' && /^[A-Za-z0-9_-]{3,20}$/.test(v.u) ? v.u : null;
    return { day, score: Math.round(v.s), from };
  } catch {
    return null; // outside Reddit (local harness) or a malformed link
  }
};

export const shareChallenge = async (
  opts: { day: string; number: number; name: string; score: number; username: string | null },
  onFallback: (msg: string) => void
) => {
  const score = Math.round(opts.score);
  try {
    await showShareSheet({
      title: `Draw ${opts.name} from memory`,
      text: `I drew ${opts.name} from memory and matched ${score}% of the real outline (Doodle Atlas #${opts.number}). Can you beat it?`,
      data: JSON.stringify({ t: 'dc', d: opts.day, s: score, u: opts.username ?? undefined }),
    });
  } catch {
    onFallback('Sharing is not available here. Copy the post link instead.');
  }
};
