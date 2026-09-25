import { User } from 'oidc-client-ts';
import { describe, expect, it } from 'vitest';
import { createUserManager, SCOPES } from './oidc';

describe('createUserManager', () => {
  it('PKCE code flow, không tự renew', () => {
    const { settings } = createUserManager();
    expect(settings.client_id).toBe('profitbrain-spa');
    expect(settings.response_type).toBe('code');
    expect(settings.scope).toBe(SCOPES);
    expect(settings.redirect_uri).toBe('http://localhost:5173/callback');
    expect(settings.post_logout_redirect_uri).toBe('http://localhost:5173/');
    expect(settings.automaticSilentRenew).toBe(false);
  });

  it('token chỉ nằm trong bộ nhớ, không ghi vào localStorage/sessionStorage', async () => {
    const um = createUserManager();
    await um.storeUser(
      new User({ access_token: 'secret', token_type: 'Bearer', profile: { sub: 'u' } as never }),
    );

    expect((await um.getUser())?.access_token).toBe('secret');
    const keys = [...Object.keys(localStorage), ...Object.keys(sessionStorage)];
    expect(keys.some((k) => k.startsWith('oidc.user'))).toBe(false);
  });
});
