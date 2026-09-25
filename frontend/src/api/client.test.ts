/// <reference types="node" />
import { http, HttpResponse } from 'msw';
// jsdom's File/Blob không tương thích với cách @mswjs/interceptors đọc FormData trên Node hiện tại
// (request treo vô thời hạn, xem mswjs/msw#2415) — dùng File gốc của Node để test upload multipart.
import { File as NodeFile } from 'node:buffer';
import { describe, expect, it, vi } from 'vitest';
import { API } from '@/test/msw/handlers';
import { server } from '@/test/msw/server';
import { apiFetch, apiUpload, configureApiClient, type AuthHooks } from './client';
import { ApiError } from './errors';

function setup(overrides: Partial<AuthHooks> = {}) {
  const hooks = {
    getAccessToken: vi.fn(async () => 'old'),
    renewAccessToken: vi.fn(async (): Promise<string | null> => 'new'),
    onUnauthenticated: vi.fn(),
    ...overrides,
  };
  configureApiClient(hooks);
  return hooks;
}

describe('apiFetch', () => {
  it('gửi Bearer token và JSON body, trả JSON', async () => {
    setup();
    let seen: { auth: string | null; body: unknown } | undefined;
    server.use(
      http.post(`${API}/things`, async ({ request }) => {
        seen = { auth: request.headers.get('Authorization'), body: await request.json() };
        return HttpResponse.json({ id: 1 }, { status: 201 });
      }),
    );

    await expect(apiFetch('/things', { method: 'POST', json: { name: 'A' } })).resolves.toEqual({ id: 1 });
    expect(seen).toEqual({ auth: 'Bearer old', body: { name: 'A' } });
  });

  it('204 trả undefined', async () => {
    setup();
    server.use(http.delete(`${API}/things/1`, () => new HttpResponse(null, { status: 204 })));
    await expect(apiFetch('/things/1', { method: 'DELETE' })).resolves.toBeUndefined();
  });

  it('400 ProblemDetails → ApiError có fieldErrors', async () => {
    setup();
    server.use(
      http.post(`${API}/things`, () =>
        HttpResponse.json(
          { title: 'Dữ liệu không hợp lệ', status: 400, errors: { name: ['Tên không được để trống'] } },
          { status: 400 },
        ),
      ),
    );
    const err = await apiFetch('/things', { method: 'POST', json: {} }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect((err as ApiError).fieldErrors).toEqual({ name: ['Tên không được để trống'] });
  });

  it('403 body rỗng vẫn tạo ApiError', async () => {
    setup();
    server.use(http.get(`${API}/secret`, () => new HttpResponse(null, { status: 403 })));
    await expect(apiFetch('/secret')).rejects.toMatchObject({ status: 403, problem: {} });
  });

  it('401 → renew một lần rồi thử lại bằng token mới', async () => {
    const hooks = setup();
    server.use(
      http.get(`${API}/me`, ({ request }) =>
        request.headers.get('Authorization') === 'Bearer new'
          ? HttpResponse.json({ ok: true })
          : new HttpResponse(null, { status: 401 }),
      ),
    );
    await expect(apiFetch('/me')).resolves.toEqual({ ok: true });
    expect(hooks.renewAccessToken).toHaveBeenCalledTimes(1);
    expect(hooks.onUnauthenticated).not.toHaveBeenCalled();
  });

  it('renew thất bại → onUnauthenticated chỉ gọi 1 lần dù nhiều request song song', async () => {
    const hooks = setup({ renewAccessToken: vi.fn(async () => null) });
    server.use(http.get(`${API}/me`, () => new HttpResponse(null, { status: 401 })));
    await Promise.allSettled([apiFetch('/me'), apiFetch('/me'), apiFetch('/me')]);
    expect(hooks.onUnauthenticated).toHaveBeenCalledTimes(1);
  });

  it('lỗi mạng → ApiError status 0', async () => {
    setup();
    server.use(http.get(`${API}/me`, () => HttpResponse.error()));
    await expect(apiFetch('/me')).rejects.toMatchObject({ status: 0 });
  });

  it('503 đọc header Retry-After', async () => {
    setup();
    server.use(
      http.get(`${API}/me`, () => new HttpResponse(null, { status: 503, headers: { 'Retry-After': '30' } })),
    );
    await expect(apiFetch('/me')).rejects.toMatchObject({ status: 503, retryAfterSeconds: 30 });
  });
});

describe('apiUpload', () => {
  it('gửi multipart kèm Bearer, trả JSON 202', async () => {
    setup();
    let auth: string | null = null;
    server.use(
      http.post(`${API}/datasets/d1/uploads`, ({ request }) => {
        auth = request.headers.get('Authorization');
        return HttpResponse.json({ versionId: 'v1' }, { status: 202 });
      }),
    );
    const form = new FormData();
    form.append('file', new NodeFile(['a;b'], 'doanh-thu.csv') as unknown as Blob);
    await expect(apiUpload('/datasets/d1/uploads', form)).resolves.toEqual({ versionId: 'v1' });
    expect(auth).toBe('Bearer old');
  });

  it('413 → ApiError 413', async () => {
    setup();
    server.use(
      http.post(`${API}/datasets/d1/uploads`, () =>
        HttpResponse.json({ title: 'Payload Too Large' }, { status: 413 }),
      ),
    );
    await expect(apiUpload('/datasets/d1/uploads', new FormData())).rejects.toMatchObject({ status: 413 });
  });

  it('kết nối bị cắt (Kestrel chặn file quá lớn) → ApiError status 0', async () => {
    setup();
    server.use(http.post(`${API}/datasets/d1/uploads`, () => HttpResponse.error()));
    await expect(apiUpload('/datasets/d1/uploads', new FormData())).rejects.toMatchObject({ status: 0 });
  });
});
