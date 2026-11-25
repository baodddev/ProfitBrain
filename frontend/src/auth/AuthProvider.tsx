import type { User, UserManager } from 'oidc-client-ts';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AuthContext, type AuthContextValue, type AuthStatus } from './authContext';
import { currentPath, safeReturnTo } from './returnTo';

type AuthUserManager = Pick<
  UserManager,
  'getUser' | 'signinRedirect' | 'signinRedirectCallback' | 'signoutRedirect' | 'revokeTokens' | 'events'
>;

// StrictMode chạy effect 2 lần: code chỉ đổi được một lần nên cùng URL phải dùng chung một promise.
// Chỉ giữ chuỗi returnTo đã làm sạch để không giữ đối tượng User (kèm token) trong bộ nhớ.
const pendingCallbacks = new Map<string, Promise<string>>();

interface AuthProviderProps {
  userManager: AuthUserManager;
  onAccessTokenExpiring?: () => void;
  children: ReactNode;
}

export function AuthProvider({ userManager, onAccessTokenExpiring, children }: AuthProviderProps) {
  const [user, setUser] = useState<User | null>(null);
  const [status, setStatus] = useState<AuthStatus>('loading');
  // signoutRedirect gọi removeUser() (bắn userUnloaded) trước khi chuyển trang; nếu lúc đó về 'anonymous'
  // thì RequireAuth sẽ signinRedirect, hủy điều hướng endsession → cookie Identity còn → tự đăng nhập lại.
  const signingOutRef = useRef(false);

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
      if (!signingOutRef.current) setStatus('anonymous');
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
      signIn: (returnTo = currentPath()) => {
        pendingCallbacks.clear();
        return userManager.signinRedirect({ state: { returnTo } });
      },
      signOut: async () => {
        signingOutRef.current = true;
        setStatus('signingOut');
        pendingCallbacks.clear();
        try {
          const idToken = (await userManager.getUser())?.id_token;
          // Thu hồi refresh token trước để phiên biến mất khỏi /me/sessions kể cả khi endsession lỗi.
          await userManager.revokeTokens(['refresh_token']).catch(() => undefined);
          await userManager.signoutRedirect({ id_token_hint: idToken });
        } catch (e) {
          // Không rời được trang: trả trạng thái theo user còn trong bộ nhớ rồi ném lỗi cho nơi gọi (AppShell báo toast).
          signingOutRef.current = false;
          const u = await userManager.getUser().catch(() => null);
          const valid = u && !u.expired ? u : null;
          setUser(valid);
          setStatus(valid ? 'authenticated' : 'anonymous');
          throw e;
        }
      },
      completeSignin: async (url) => {
        let pending = pendingCallbacks.get(url);
        if (!pending) {
          pending = userManager
            .signinRedirectCallback(url)
            .then((signedIn) =>
              safeReturnTo((signedIn.state as { returnTo?: unknown } | undefined)?.returnTo),
            )
            .catch((e: unknown) => {
              pendingCallbacks.delete(url);
              throw e;
            });
          pendingCallbacks.set(url, pending);
        }
        return pending;
      },
    }),
    [status, user, userManager],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
