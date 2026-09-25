import type { User } from 'oidc-client-ts';
import { createContext, useContext } from 'react';

/** `signingOut`: đang rời trang sang endsession; không được tự đăng nhập lại. */
export type AuthStatus = 'loading' | 'authenticated' | 'anonymous' | 'signingOut';

export interface AuthContextValue {
  status: AuthStatus;
  user: User | null;
  signIn: (returnTo?: string) => Promise<void>;
  signOut: () => Promise<void>;
  /** Xử lý redirect từ Identity, trả về đường dẫn nội bộ an toàn để quay lại. */
  completeSignin: (url: string) => Promise<string>;
}

export const AuthContext = createContext<AuthContextValue | null>(null);

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth phải nằm trong <AuthProvider>');
  return ctx;
}
