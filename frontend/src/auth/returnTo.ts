const FALLBACK = '/';

/** Chỉ nhận đường dẫn nội bộ; chặn open redirect ("//evil", "/\evil", URL tuyệt đối) và vòng lặp về /callback. */
export function safeReturnTo(value: unknown): string {
  if (typeof value !== 'string' || !value.startsWith('/')) return FALLBACK;
  if (value.startsWith('//') || value.startsWith('/\\')) return FALLBACK;
  const lower = value.toLowerCase();
  if (
    lower === '/callback' ||
    lower.startsWith('/callback?') ||
    lower.startsWith('/callback#') ||
    lower.startsWith('/callback/')
  )
    return FALLBACK;
  return value;
}

export const currentPath = () => window.location.pathname + window.location.search + window.location.hash;
