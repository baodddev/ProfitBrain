import type { UserManager } from 'oidc-client-ts';

const RENEW_BEFORE_SECONDS = 30;

/**
 * Lấy access token và renew bằng refresh token, **single-flight**: mọi lời gọi đồng thời dùng chung một request.
 * Renew lỗi một lần thì chốt luôn: không gọi signinSilent nữa (refresh token đã chết), app sẽ đi onUnauthenticated
 * → đăng nhập lại toàn trang, tạo phiên mới.
 */
export function createTokenSession(um: Pick<UserManager, 'getUser' | 'signinSilent'>) {
  let renewing: Promise<string | null> | null = null;
  let failed = false;

  const renew = () => {
    if (failed) return Promise.resolve(null);
    renewing ??= um
      .signinSilent()
      .then((user) => user?.access_token ?? null)
      .catch(() => null)
      .then((token) => {
        if (token === null) failed = true;
        return token;
      })
      .finally(() => {
        renewing = null;
      });
    return renewing;
  };

  const getAccessToken = async () => {
    if (failed) return null;
    if (renewing) return renewing;
    const user = await um.getUser();
    if (!user) return null;
    if (user.expired || (user.expires_in ?? 0) < RENEW_BEFORE_SECONDS) return renew();
    return user.access_token;
  };

  return { getAccessToken, renew };
}
