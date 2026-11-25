import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { StrictMode, useEffect, useState } from 'react';
import { MemoryRouter } from 'react-router';
import { describe, expect, it, vi } from 'vitest';
import { createFakeUserManager } from '@/test/fakeUserManager';
import { useAuth } from './authContext';
import { AuthProvider } from './AuthProvider';
import { RequireAuth } from './RequireAuth';

function Probe() {
  const auth = useAuth();
  return (
    <>
      <p>status: {auth.status}</p>
      <button onClick={() => void auth.signOut().catch(() => undefined)}>out</button>
      <button onClick={() => void auth.signIn('/x?a=1')}>in</button>
    </>
  );
}

function CompleteProbe({ url }: { url: string }) {
  const { completeSignin } = useAuth();
  const [to, setTo] = useState<string | null>(null);
  useEffect(() => {
    void completeSignin(url).then(setTo);
  }, [completeSignin, url]);
  return <p>returnTo: {to ?? '…'}</p>;
}

describe('AuthProvider', () => {
  it('không có user trong bộ nhớ → anonymous', async () => {
    const um = createFakeUserManager();
    render(
      <AuthProvider userManager={um as never}>
        <Probe />
      </AuthProvider>,
    );
    expect(await screen.findByText('status: anonymous')).toBeInTheDocument();
  });

  it('đăng xuất: thu hồi refresh token rồi mới endsession, kể cả khi thu hồi lỗi', async () => {
    const order: string[] = [];
    const um = createFakeUserManager({
      getUser: async () => ({ id_token: 'idt', expired: false }),
      revokeTokens: async () => {
        order.push('revoke');
        throw new Error('network');
      },
      signoutRedirect: async (args: unknown) => {
        order.push(`signout:${JSON.stringify(args)}`);
      },
    });
    render(
      <AuthProvider userManager={um as never}>
        <Probe />
      </AuthProvider>,
    );
    await screen.findByText('status: authenticated');
    await userEvent.click(screen.getByRole('button', { name: 'out' }));
    await waitFor(() => expect(order).toEqual(['revoke', 'signout:{"id_token_hint":"idt"}']));
  });

  it('đăng xuất: userUnloaded bắn trước khi rời trang thì RequireAuth không gọi đăng nhập lại', async () => {
    const um = createFakeUserManager({ getUser: vi.fn(async () => ({ id_token: 'idt', expired: false })) });
    // Giống oidc-client-ts: signoutRedirect gọi removeUser() (bắn userUnloaded) trước khi chuyển sang endsession.
    um.signoutRedirect.mockImplementation(async () => {
      for (const [handler] of um.events.addUserUnloaded.mock.calls as unknown as [() => void][]) handler();
    });
    render(
      <AuthProvider userManager={um as never}>
        <MemoryRouter initialEntries={['/datasets']}>
          <RequireAuth>
            <Probe />
          </RequireAuth>
        </MemoryRouter>
      </AuthProvider>,
    );
    await screen.findByText('status: authenticated');
    await userEvent.click(screen.getByRole('button', { name: 'out' }));
    expect(await screen.findByText('Đang đăng xuất…')).toBeInTheDocument();
    await waitFor(() => expect(um.signoutRedirect).toHaveBeenCalledWith({ id_token_hint: 'idt' }));
    await new Promise((r) => setTimeout(r, 0));
    expect(um.signinRedirect).not.toHaveBeenCalled();
    expect(screen.getByText('Đang đăng xuất…')).toBeInTheDocument();
  });

  it('đăng xuất lỗi → trả lại trạng thái theo getUser và ném lỗi ra ngoài', async () => {
    const um = createFakeUserManager({ getUser: vi.fn(async () => ({ id_token: 'idt', expired: false })) });
    um.signoutRedirect.mockRejectedValue(new Error('network'));
    let caught: unknown = null;
    function OutProbe() {
      const auth = useAuth();
      return (
        <>
          <p>status: {auth.status}</p>
          <button onClick={() => void auth.signOut().catch((e: unknown) => (caught = e))}>out</button>
        </>
      );
    }
    render(
      <AuthProvider userManager={um as never}>
        <OutProbe />
      </AuthProvider>,
    );
    await screen.findByText('status: authenticated');
    await userEvent.click(screen.getByRole('button', { name: 'out' }));
    await waitFor(() => expect(caught).toBeInstanceOf(Error));
    expect(await screen.findByText('status: authenticated')).toBeInTheDocument();
  });

  it('StrictMode: completeSignin cùng URL chỉ đổi code một lần; lỗi thì xóa cache để thử lại được', async () => {
    const um = createFakeUserManager();
    const url = 'http://localhost:5173/callback?code=strict&state=s1';
    render(
      <StrictMode>
        <AuthProvider userManager={um as never}>
          <CompleteProbe url={url} />
        </AuthProvider>
      </StrictMode>,
    );
    expect(await screen.findByText('returnTo: /')).toBeInTheDocument();
    expect(um.signinRedirectCallback).toHaveBeenCalledTimes(1);

    const failUrl = 'http://localhost:5173/callback?code=fail&state=s2';
    um.signinRedirectCallback
      .mockRejectedValueOnce(new Error('network'))
      .mockResolvedValueOnce({ state: { returnTo: '/datasets' } });
    let firstErr: unknown;
    function RetryProbe() {
      const { completeSignin } = useAuth();
      const [to, setTo] = useState<string | null>(null);
      return (
        <>
          <p>retryTo: {to ?? '…'}</p>
          <button
            onClick={() => {
              completeSignin(failUrl).then(setTo, (e: unknown) => {
                firstErr = e;
              });
            }}
          >
            try
          </button>
        </>
      );
    }
    render(
      <AuthProvider userManager={um as never}>
        <RetryProbe />
      </AuthProvider>,
    );
    await userEvent.click(screen.getByRole('button', { name: 'try' }));
    await waitFor(() => expect(firstErr).toBeInstanceOf(Error));
    await userEvent.click(screen.getByRole('button', { name: 'try' }));
    expect(await screen.findByText('retryTo: /datasets')).toBeInTheDocument();
  });

  it.each([
    ['//evil.com', '/', 'code=evil'],
    ['/datasets?x=1', '/datasets?x=1', 'code=ok'],
  ])('completeSignin: state.returnTo %s → %s', async (returnTo, expected, query) => {
    const um = createFakeUserManager({
      signinRedirectCallback: vi.fn(async () => ({ state: { returnTo } })),
    });
    render(
      <AuthProvider userManager={um as never}>
        <CompleteProbe url={`http://localhost:5173/callback?${query}&state=s2`} />
      </AuthProvider>,
    );
    expect(await screen.findByText(`returnTo: ${expected}`)).toBeInTheDocument();
  });

  it('signIn gửi returnTo trong state', async () => {
    const um = createFakeUserManager();
    render(
      <AuthProvider userManager={um as never}>
        <Probe />
      </AuthProvider>,
    );
    await screen.findByText('status: anonymous');
    await userEvent.click(screen.getByRole('button', { name: 'in' }));
    expect(um.signinRedirect).toHaveBeenCalledWith({ state: { returnTo: '/x?a=1' } });
  });
});
