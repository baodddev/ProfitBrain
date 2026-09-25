import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render } from '@testing-library/react';
import type { ReactElement } from 'react';
import { createMemoryRouter, RouterProvider, type RouteObject } from 'react-router';
import { Toaster } from 'sonner';
import { vi } from 'vitest';
import { AuthContext, type AuthContextValue } from '@/auth/authContext';
import { LocationProbe } from './LocationProbe';

export function fakeAuth(overrides: Partial<AuthContextValue> = {}): AuthContextValue {
  return {
    status: 'authenticated',
    user: null,
    signIn: vi.fn(async () => {}),
    signOut: vi.fn(async () => {}),
    completeSignin: vi.fn(async () => '/'),
    ...overrides,
  };
}

interface RenderOptions {
  route?: string;
  path?: string;
  auth?: AuthContextValue;
  routes?: RouteObject[];
}

export function renderApp(
  ui: ReactElement | null,
  { route = '/', path = '/', auth = fakeAuth(), routes }: RenderOptions = {},
) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const router = createMemoryRouter(
    routes ?? [
      { path, element: ui },
      { path: '*', element: <LocationProbe /> },
    ],
    {
      initialEntries: [route],
    },
  );
  const result = render(
    <AuthContext.Provider value={auth}>
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
        <Toaster />
      </QueryClientProvider>
    </AuthContext.Provider>,
  );
  return { ...result, router, queryClient, auth };
}
