import { vi } from 'vitest';

/** UserManager giả: chỉ những gì AuthProvider dùng. */
export function createFakeUserManager(overrides: Record<string, unknown> = {}) {
  return {
    getUser: vi.fn(async () => null),
    signinRedirect: vi.fn(async () => {}),
    signinRedirectCallback: vi.fn(async () => ({ state: { returnTo: '/' } })),
    signoutRedirect: vi.fn(async () => {}),
    revokeTokens: vi.fn(async () => {}),
    events: {
      addUserLoaded: vi.fn(),
      removeUserLoaded: vi.fn(),
      addUserUnloaded: vi.fn(),
      removeUserUnloaded: vi.fn(),
      addAccessTokenExpiring: vi.fn(),
      removeAccessTokenExpiring: vi.fn(),
    },
    ...overrides,
  };
}
