import { clearAppCaches } from '@/lib/pwa';

export class ApiError extends Error {
  status: number;
  details: string[];
  code: string;
  constructor(status: number, message: string, code = 'ERROR', details: string[] = []) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export interface Meta {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

type Query = Record<string, string | number | boolean | null | undefined>;

function qs(query?: Query) {
  if (!query) return '';
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(query)) if (v !== undefined && v !== null && v !== '') p.set(k, String(v));
  const s = p.toString();
  return s ? `?${s}` : '';
}

async function request(method: string, path: string, opts: { query?: Query; body?: unknown } = {}) {
  let res: Response;
  try {
    res = await fetch(`/api/bff/${path.replace(/^\//, '')}${qs(opts.query)}`, {
      method,
      headers: opts.body !== undefined ? { 'content-type': 'application/json' } : undefined,
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
    });
  } catch {
    throw new ApiError(0, 'You appear to be offline. Check your connection and try again.', 'OFFLINE');
  }
  const json = await res.json().catch(() => null);
  if (!res.ok || json?.success === false) {
    if (res.status === 401 && json?.error === 'SESSION_EXPIRED' && typeof window !== 'undefined') {
      void clearAppCaches().finally(() => {
        window.location.assign(`/login?expired=1&next=${encodeURIComponent(window.location.pathname)}`);
      });
    }
    const details = Array.isArray(json?.details) ? json.details.map(String) : [];
    throw new ApiError(res.status, json?.message ?? 'Something went wrong. Try again.', json?.error, details);
  }
  return json as { data: unknown; meta?: Meta; message?: string };
}

/** Returns the unwrapped `data`. */
export async function api<T>(method: string, path: string, opts?: { query?: Query; body?: unknown }): Promise<T> {
  return (await request(method, path, opts)).data as T;
}

/** For paginated endpoints: returns `{ items, meta }`. */
export async function apiPage<T>(path: string, query?: Query): Promise<{ items: T[]; meta: Meta }> {
  const r = await request('GET', path, { query });
  return { items: (r.data ?? []) as T[], meta: r.meta ?? { page: 1, pageSize: 20, total: 0, totalPages: 1 } };
}

export const get = <T>(path: string, query?: Query) => api<T>('GET', path, { query });
export const post = <T>(path: string, body?: unknown) => api<T>('POST', path, { body: body ?? {} });
export const put = <T>(path: string, body?: unknown) => api<T>('PUT', path, { body });
export const patch = <T>(path: string, body?: unknown) => api<T>('PATCH', path, { body });
export const del = <T = null>(path: string) => api<T>('DELETE', path);

/** One readable string for a failed request, including field problems. */
export function errorText(e: unknown): string {
  if (e instanceof ApiError) {
    return e.details.length ? `${e.message} ${e.details.join(' ')}` : e.message;
  }
  return e instanceof Error ? e.message : 'Something went wrong. Try again.';
}
