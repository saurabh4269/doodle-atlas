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
