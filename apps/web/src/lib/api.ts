const envApiOrigin =
  process.env.NEXT_PUBLIC_API_URL !== undefined
    ? process.env.NEXT_PUBLIC_API_URL.replace(/\/api\/v1\/?$/, '')
    : undefined;
export const API_ORIGIN =
  envApiOrigin !== undefined
    ? envApiOrigin
    : typeof window !== 'undefined'
      ? `http://${window.location.hostname}:4000`
      : 'http://127.0.0.1:4000';
export const API_BASE = `${API_ORIGIN}/api/v1`;

export class ApiError extends Error {
  status: number;
  code: string;
  details?: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export function resolveMediaUrl(path?: string | null): string {
  if (!path) return '';
  if (path.startsWith('http://') || path.startsWith('https://')) return path;
  return `${API_ORIGIN}${path.startsWith('/') ? '' : '/'}${path}`;
}

export function getDeviceFingerprint(): string {
  if (typeof window === 'undefined') return 'ssr-browser';
  let fp = localStorage.getItem('ss_device_fp');
  if (!fp) {
    fp = `web-${crypto.randomUUID().slice(0, 12)}`;
    localStorage.setItem('ss_device_fp', fp);
  }
  return fp;
}

export function getDeviceName(): string {
  if (typeof navigator === 'undefined') return 'Web Browser';
  const ua = navigator.userAgent;
  if (ua.includes('Edg/')) return 'Edge Desktop';
  if (ua.includes('Chrome/')) return 'Chrome Browser';
  if (ua.includes('Firefox/')) return 'Firefox Browser';
  if (ua.includes('Safari/')) return 'Safari Browser';
  return 'Web Browser';
}

export function getStoredTokens() {
  if (typeof window === 'undefined') return { accessToken: null, refreshToken: null };
  return {
    accessToken: localStorage.getItem('ss_access_token'),
    refreshToken: localStorage.getItem('ss_refresh_token')
  };
}

export function setStoredTokens(accessToken: string | null, refreshToken: string | null) {
  if (typeof window === 'undefined') return;
  if (accessToken) localStorage.setItem('ss_access_token', accessToken);
  else localStorage.removeItem('ss_access_token');
  if (refreshToken) localStorage.setItem('ss_refresh_token', refreshToken);
  else localStorage.removeItem('ss_refresh_token');
}

async function tryRefresh(): Promise<string | null> {
  const { refreshToken } = getStoredTokens();
  if (!refreshToken) return null;
  try {
    const res = await fetch(`${API_BASE}/auth/refresh`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refreshToken })
    });
    if (!res.ok) {
      setStoredTokens(null, null);
      return null;
    }
    const data = await res.json();
    setStoredTokens(data.accessToken, data.refreshToken);
    return data.accessToken as string;
  } catch {
    return null;
  }
}

export async function apiFetch<T>(path: string, init: RequestInit = {}, retryOnAuth = true): Promise<T> {
  const { accessToken } = getStoredTokens();
  const isFormData = typeof FormData !== 'undefined' && init.body instanceof FormData;

  const headers = new Headers(init.headers);
  if (!isFormData && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (accessToken && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${accessToken}`);
  }

  const res = await fetch(`${API_BASE}${path.startsWith('/') ? path : `/${path}`}`, {
    ...init,
    headers
  });

  if (res.status === 401 && retryOnAuth) {
    const bodyClone = await res.clone().json().catch(() => null);
    if (bodyClone?.error?.code === 'TOKEN_EXPIRED') {
      const nextToken = await tryRefresh();
      if (nextToken) {
        return apiFetch<T>(path, init, false);
      }
    }
  }

  const payload = await res.json().catch(() => null);
  if (!res.ok) {
    throw new ApiError(
      res.status,
      payload?.error?.code ?? 'REQUEST_FAILED',
      payload?.error?.message ?? `Request failed with status ${res.status}`,
      payload?.error?.details
    );
  }
  return payload as T;
}
