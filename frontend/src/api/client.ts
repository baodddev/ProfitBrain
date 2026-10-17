import { env } from '@/config/env';
import { ApiError, toApiError } from './errors';

export interface AuthHooks {
  getAccessToken: () => Promise<string | null>;
  /** Phải là single-flight: nhiều lời gọi đồng thời dùng chung một lần refresh (quyết định #14 backend). */
  renewAccessToken: () => Promise<string | null>;
  onUnauthenticated: () => void;
}

let hooks: AuthHooks = {
  getAccessToken: async () => null,
  renewAccessToken: async () => null,
  onUnauthenticated: () => {},
};
let redirecting = false;

export function configureApiClient(next: AuthHooks) {
  hooks = next;
  redirecting = false;
}

export const apiUrl = (path: string) => `${env.apiBaseUrl}${path}`;

export type ApiRequest = Omit<RequestInit, 'body'> & { json?: unknown; body?: BodyInit };

function signalUnauthenticated() {
  // Nhiều request cùng 401 chỉ được kích hoạt một lần chuyển trang đăng nhập.
  if (redirecting) return;
  redirecting = true;
  hooks.onUnauthenticated();
}

/** Thử với token hiện tại; 401 → renew một lần rồi thử lại; vẫn 401 → đăng nhập lại. */
async function withAuthRetry<R extends { status: number }>(
  attempt: (token: string | null) => Promise<R>,
): Promise<R> {
  let res = await attempt(await hooks.getAccessToken());
  if (res.status === 401) {
    const fresh = await hooks.renewAccessToken();
    if (fresh) res = await attempt(fresh);
    if (res.status === 401) signalUnauthenticated();
  }
  return res;
}

async function send(path: string, req: ApiRequest, token: string | null): Promise<Response> {
  const { json, body: rawBody, headers: rawHeaders, ...init } = req;
  const headers = new Headers(rawHeaders);
  if (!headers.has('Accept')) headers.set('Accept', 'application/json');
  if (token) headers.set('Authorization', `Bearer ${token}`);
  let body = rawBody;
  if (json !== undefined) {
    headers.set('Content-Type', 'application/json');
    body = JSON.stringify(json);
  }
  try {
    return await fetch(apiUrl(path), { ...init, headers, body });
  } catch (e) {
    if (e instanceof DOMException && e.name === 'AbortError') throw e;
    throw new ApiError(0, { title: 'Không kết nối được máy chủ' });
  }
}

export async function apiFetch<T>(path: string, req: ApiRequest = {}): Promise<T> {
  const res = await withAuthRetry((token) => send(path, req, token));
  if (!res.ok) throw await toApiError(res);
  const text = await res.text();
  return (text ? JSON.parse(text) : undefined) as T;
}

/** Gọi endpoint trả text/event-stream; trả về Response để đọc body dần. Lỗi HTTP (trước stream) → ApiError. */
export async function apiStream(path: string, req: ApiRequest = {}): Promise<Response> {
  const headers = new Headers(req.headers);
  headers.set('Accept', 'text/event-stream');
  const res = await withAuthRetry((token) => send(path, { ...req, headers }, token));
  if (!res.ok) throw await toApiError(res);
  return res;
}

/** Tải file (vd. báo cáo PDF/Excel); tên file lấy từ `Content-Disposition` nếu có. */
export async function apiBlob(path: string): Promise<{ blob: Blob; fileName: string | null }> {
  const headers = new Headers({ Accept: '*/*' });
  const res = await withAuthRetry((token) => send(path, { headers }, token));
  if (!res.ok) throw await toApiError(res);
  const match = /filename="?([^";]+)"?/i.exec(res.headers.get('Content-Disposition') ?? '');
  return { blob: await res.blob(), fileName: match?.[1] ?? null };
}

interface XhrResult {
  status: number;
  text: string;
  retryAfter: string | null;
  correlationId: string | null;
}

/** Upload multipart có báo tiến độ (fetch không hỗ trợ upload progress). */
export async function apiUpload<T>(
  path: string,
  form: FormData,
  opts: { onProgress?: (fraction: number) => void; signal?: AbortSignal } = {},
): Promise<T> {
  const attempt = (token: string | null) =>
    new Promise<XhrResult>((resolve, reject) => {
      if (opts.signal?.aborted) return reject(new DOMException('Đã hủy upload', 'AbortError'));
      const xhr = new XMLHttpRequest();
      xhr.open('POST', apiUrl(path));
      xhr.setRequestHeader('Accept', 'application/json');
      if (token) xhr.setRequestHeader('Authorization', `Bearer ${token}`);
      xhr.upload.onprogress = (e) => {
        if (e.lengthComputable) opts.onProgress?.(e.loaded / e.total);
      };
      xhr.onload = () =>
        resolve({
          status: xhr.status,
          text: xhr.responseText,
          retryAfter: xhr.getResponseHeader('Retry-After'),
          correlationId: xhr.getResponseHeader('X-Correlation-ID'),
        });
      // Kestrel có thể cắt kết nối khi body quá lớn → trình duyệt chỉ thấy lỗi mạng.
      xhr.onerror = () => reject(new ApiError(0, { title: 'Không kết nối được máy chủ' }));
      xhr.onabort = () => reject(new DOMException('Đã hủy upload', 'AbortError'));
      opts.signal?.addEventListener('abort', () => xhr.abort(), { once: true });
      xhr.send(form);
    });

  const res = await withAuthRetry(attempt);
  if (res.status < 200 || res.status >= 300) {
    const headers = new Headers();
    if (res.retryAfter) headers.set('Retry-After', res.retryAfter);
    if (res.correlationId) headers.set('X-Correlation-ID', res.correlationId);
    throw await toApiError(new Response(res.text || null, { status: res.status, headers }));
  }
  return (res.text ? JSON.parse(res.text) : undefined) as T;
}
