import type { User, UserManager } from 'oidc-client-ts';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { AuthContext, type AuthContextValue, type AuthStatus } from './authContext';
import { currentPath, safeReturnTo } from './returnTo';

type AuthUserManager = Pick<
  UserManager,
  'getUser' | 'signinRedirect' | 'signinRedirectCallback' | 'signoutRedirect' | 'revokeTokens' | 'events'
>;

// StrictMode chạy effect 2 lần: code chỉ đổi được một lần nên cùng URL phải dùng chung một promise.
const pendingCallbacks = new Map<string, Promise<User>>();

interface AuthProviderProps {
  userManager: AuthUserManager;
  onAccessTokenExpiring?: () => void;
  children: ReactNode;
}

export function AuthProvider({ userManager, onAccessTokenExpiring, children }: AuthProviderProps) {
  const [user, setUser] = useState<User | null>(null);
  const [status, setStatus] = useState<AuthStatus>('loading');

  useEffect(() => {
    let alive = true;
    void userManager.getUser().then((u) => {
      if (!alive) return;
      const valid = u && !u.expired ? u : null;
      setUser(valid);
      setStatus(valid ? 'authenticated' : 'anonymous');
    });
    const onLoaded = (u: User) => {
      setUser(u);
      setStatus('authenticated');
    };
    const onUnloaded = () => {
      setUser(null);
      setStatus('anonymous');
    };
    const onExpiring = () => onAccessTokenExpiring?.();
    userManager.events.addUserLoaded(onLoaded);
    userManager.events.addUserUnloaded(onUnloaded);
    userManager.events.addAccessTokenExpiring(onExpiring);
    return () => {
      alive = false;
      userManager.events.removeUserLoaded(onLoaded);
      userManager.events.removeUserUnloaded(onUnloaded);
      userManager.events.removeAccessTokenExpiring(onExpiring);
    };
  }, [userManager, onAccessTokenExpiring]);

  const value = useMemo<AuthContextValue>(
    () => ({
      status,
      user,
      signIn: (returnTo = currentPath()) => userManager.signinRedirect({ state: { returnTo } }),
      signOut: async () => {
        const idToken = (await userManager.getUser())?.id_token;
        // Thu hồi refresh token trước để phiên biến mất khỏi /me/sessions kể cả khi endsession lỗi.
        await userManager.revokeTokens(['refresh_token']).catch(() => undefined);
        await userManager.signoutRedirect({ id_token_hint: idToken });
      },
      completeSignin: async (url) => {
        let pending = pendingCallbacks.get(url);
        if (!pending) {
          pending = userManager.signinRedirectCallback(url);
          pendingCallbacks.set(url, pending);
        }
        const signedIn = await pending;
        return safeReturnTo((signedIn.state as { returnTo?: unknown } | undefined)?.returnTo);
      },
    }),
    [status, user, userManager],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
