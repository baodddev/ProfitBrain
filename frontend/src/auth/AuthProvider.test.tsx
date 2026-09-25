import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { createFakeUserManager } from '@/test/fakeUserManager';
import { useAuth } from './authContext';
import { AuthProvider } from './AuthProvider';

function Probe() {
  const auth = useAuth();
  return (
    <>
      <p>status: {auth.status}</p>
      <button onClick={() => void auth.signOut()}>out</button>
    </>
  );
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
});
