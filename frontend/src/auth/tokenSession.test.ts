import { describe, expect, it, vi } from 'vitest';
import { createTokenSession } from './tokenSession';

type FakeUser = { access_token: string; expired: boolean; expires_in: number };

function manager(
  user: FakeUser | null,
  silent: () => Promise<unknown> = async () => ({ access_token: 'new' }),
) {
  return { getUser: vi.fn(async () => user), signinSilent: vi.fn(silent) };
}

describe('createTokenSession', () => {
  it('nhiều lời gọi đồng thời chỉ refresh một lần', async () => {
    let resolve!: (u: unknown) => void;
    const um = manager(
      { access_token: 'old', expired: true, expires_in: 0 },
      () => new Promise((r) => (resolve = r)),
    );
    const session = createTokenSession(um as never);

    const calls = [session.renew(), session.renew(), session.getAccessToken()];
    resolve({ access_token: 'new' });

    await expect(Promise.all(calls)).resolves.toEqual(['new', 'new', 'new']);
    expect(um.signinSilent).toHaveBeenCalledTimes(1);
  });

  it('refresh xong thì lần renew sau gọi lại signinSilent', async () => {
    const um = manager(null);
    const session = createTokenSession(um as never);
    await session.renew();
    await session.renew();
    expect(um.signinSilent).toHaveBeenCalledTimes(2);
  });

  it('token còn hạn trả luôn, không refresh', async () => {
    const um = manager({ access_token: 'old', expired: false, expires_in: 600 });
    await expect(createTokenSession(um as never).getAccessToken()).resolves.toBe('old');
    expect(um.signinSilent).not.toHaveBeenCalled();
  });

  it('token còn dưới 30 giây thì refresh trước', async () => {
    const um = manager({ access_token: 'old', expired: false, expires_in: 10 });
    await expect(createTokenSession(um as never).getAccessToken()).resolves.toBe('new');
  });

  it('chưa đăng nhập trả null', async () => {
    const um = manager(null);
    await expect(createTokenSession(um as never).getAccessToken()).resolves.toBeNull();
    expect(um.signinSilent).not.toHaveBeenCalled();
  });

  it('refresh lỗi (refresh token bị thu hồi) trả null', async () => {
    const um = manager(null, async () => {
      throw new Error('invalid_grant');
    });
    await expect(createTokenSession(um as never).renew()).resolves.toBeNull();
  });

  it('refresh lỗi một lần thì chốt: renew/getAccessToken sau đó trả null, không gọi lại signinSilent', async () => {
    const um = manager({ access_token: 'old', expired: true, expires_in: 0 }, async () => {
      throw new Error('invalid_grant');
    });
    const session = createTokenSession(um as never);
    await expect(session.renew()).resolves.toBeNull();
    await expect(session.renew()).resolves.toBeNull();
    await expect(session.getAccessToken()).resolves.toBeNull();
    expect(um.signinSilent).toHaveBeenCalledTimes(1);
  });
});
