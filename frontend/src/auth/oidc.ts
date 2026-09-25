import { InMemoryWebStorage, UserManager, WebStorageStateStore } from 'oidc-client-ts';
import { env } from '@/config/env';

export const SCOPES = 'openid profile email offline_access api analysis';

export function createUserManager() {
  return new UserManager({
    authority: env.authority,
    client_id: env.clientId,
    redirect_uri: `${env.appUrl}/callback`,
    post_logout_redirect_uri: `${env.appUrl}/`,
    response_type: 'code',
    scope: SCOPES,
    // Token chỉ trong bộ nhớ (thiết kế 10.3). State PKCE vẫn ở sessionStorage (mặc định) để sống qua redirect.
    userStore: new WebStorageStateStore({ store: new InMemoryWebStorage() }),
    // Không tự renew: refresh token dùng lại bị thu hồi cả chuỗi (quyết định #14 backend) → renew qua tokenSession.
    automaticSilentRenew: false,
    loadUserInfo: false,
  });
}

export const userManager = createUserManager();
