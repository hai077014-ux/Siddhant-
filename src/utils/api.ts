import { createApiDeduplicator } from './perfProfile';

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

const getDeduplicator = createApiDeduplicator();

export function invalidateApiCache(urlPrefix?: string): void {
  getDeduplicator.invalidate(urlPrefix);
}

export async function apiRequest<T>(
  url: string,
  options: {
    method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
    body?: unknown;
    token?: string | null;
    timeoutMs?: number;
    cacheTtlMs?: number;
  } = {}
): Promise<T> {
  const method = options.method || 'GET';

  const executeFetch = async (): Promise<T> => {
    const headers: Record<string, string> = {};
    if (options.body !== undefined) {
      headers['Content-Type'] = 'application/json';
    }
    if (options.token) {
      headers.Authorization = `Bearer ${options.token}`;
    }

    const timeoutMs = options.timeoutMs ?? 20_000;
    const controller = new AbortController();
    const timer = timeoutMs > 0 ? window.setTimeout(() => controller.abort(), timeoutMs) : null;

    let res: Response;
    try {
      res = await fetch(url, {
        method,
        headers,
        body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
        signal: controller.signal,
      });
    } catch (err: any) {
      if (err?.name === 'AbortError') {
        throw new ApiError(
          'Server took too long to respond on this connection. Please check your internet and try again.',
          408
        );
      }
      throw new ApiError(err?.message || 'Network error. Please check your internet connection.', 0);
    } finally {
      if (timer !== null) {
        window.clearTimeout(timer);
      }
    }

    const text = await res.text();
    let data: any = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      data = { error: text || `Request failed (${res.status})` };
    }

    if (!res.ok) {
      throw new ApiError(data?.error || `Request failed with status ${res.status}`, res.status);
    }

    return data as T;
  };

  // Deduplicate identical concurrent GET requests and honor explicit short-TTL caches (e.g. public config)
  if (method === 'GET') {
    const dedupKey = `${url}::${options.token ? options.token.slice(-16) : 'anon'}`;
    return getDeduplicator.run(dedupKey, executeFetch, {
      ttlMs: options.cacheTtlMs ?? 0,
    });
  }

  // Mutations invalidate any cached public config so fresh settings reflect immediately
  const result = await executeFetch();
  if (url.includes('/settings') || url.includes('/auth/owner/setup')) {
    getDeduplicator.invalidate('/api/public/config');
  }
  return result;
}
