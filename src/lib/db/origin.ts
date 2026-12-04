const SAFE_HOST = /^[a-z0-9.-]+(:\d+)?$/i;

function firstHeader(value: string | null): string | null {
  if (!value) return null;
  const first = value.split(',')[0]?.trim();
  return first || null;
}

function isLocalHost(host: string): boolean {
  const lower = host.toLowerCase();
  return lower.startsWith('localhost') || lower.startsWith('127.0.0.1') || lower.startsWith('0.0.0.0');
}

function configuredAppUrl(): string | null {
  const raw = process.env.APP_URL?.trim() || process.env.NEXT_PUBLIC_APP_URL?.trim();
  if (!raw) return null;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.origin;
    }
  } catch {
    return null;
  }
  return null;
}

/**
 * Resolves the public origin safely behind reverse proxies (Vercel, Cloud Run, nginx).
 */
export function resolveOrigin(h: Headers, fallbackUrl?: string): string {
  const fHost = firstHeader(h.get('x-forwarded-host'));
  if (fHost && SAFE_HOST.test(fHost) && !isLocalHost(fHost)) {
    const fProto = firstHeader(h.get('x-forwarded-proto'));
    const proto = fProto === 'http' || fProto === 'https' ? fProto : 'https';
    return `${proto}://${fHost}`;
  }

  const host = firstHeader(h.get('host'));
  if (host && SAFE_HOST.test(host) && !isLocalHost(host)) {
    const fProto = firstHeader(h.get('x-forwarded-proto'));
    const proto = fProto === 'http' || fProto === 'https' ? fProto : 'https';
    return `${proto}://${host}`;
  }

  const appUrl = configuredAppUrl();
  if (appUrl) return appUrl;

  if (fHost && SAFE_HOST.test(fHost)) {
    const fProto = firstHeader(h.get('x-forwarded-proto'));
    const proto = fProto === 'http' || fProto === 'https' ? fProto : isLocalHost(fHost) ? 'http' : 'https';
    return `${proto}://${fHost}`;
  }

  if (host && SAFE_HOST.test(host)) {
    const fProto = firstHeader(h.get('x-forwarded-proto'));
    const proto = fProto === 'http' || fProto === 'https' ? fProto : isLocalHost(host) ? 'http' : 'https';
    return `${proto}://${host}`;
  }

  if (fallbackUrl) {
    try {
      return new URL(fallbackUrl).origin;
    } catch {
      // ignore invalid fallback URL
    }
  }

  return 'http://localhost:3000';
}

export function isHttpsOrigin(origin: string): boolean {
  return origin.startsWith('https://');
}

export function safeNextPath(next: string | null | undefined, fallback = '/app'): string {
  if (!next) return fallback;
  if (next.startsWith('/') && !next.startsWith('//') && !next.includes('\\')) return next;
  return fallback;
}
