import { QueryClientProvider } from '@tanstack/react-query';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { createBrowserRouter } from 'react-router';
import { RouterProvider } from 'react-router/dom';
import { toast } from 'sonner';
import { configureApiClient } from '@/api/client';
import { AppToaster } from '@/app/AppToaster';
import { createQueryClient } from '@/app/queryClient';
import { appRoutes } from '@/app/router';
import { AuthProvider } from '@/auth/AuthProvider';
import { userManager } from '@/auth/oidc';
import { currentPath } from '@/auth/returnTo';
import { createTokenSession } from '@/auth/tokenSession';
import './index.css';

const session = createTokenSession(userManager);
configureApiClient({
  getAccessToken: session.getAccessToken,
  renewAccessToken: session.renew,
  onUnauthenticated: () =>
    void userManager
      .signinRedirect({ state: { returnTo: currentPath() } })
      .catch(() => toast.error('Không mở được trang đăng nhập. Vui lòng tải lại trang.')),
});

const queryClient = createQueryClient();
const router = createBrowserRouter(appRoutes);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AuthProvider userManager={userManager} onAccessTokenExpiring={session.renew}>
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
        <AppToaster />
      </QueryClientProvider>
    </AuthProvider>
  </StrictMode>,
);
