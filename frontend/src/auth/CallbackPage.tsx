import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router';
import { Button } from '@/components/ui/Button';
import { FullPageMessage, FullPageSpinner } from '@/components/ui/FullPage';
import { useAuth } from './authContext';

function describeSigninError(e: unknown): string {
  const code = (e as { error?: string } | null)?.error;
  const message = e instanceof Error ? e.message : String(e);
  if (code === 'access_denied') return 'Tài khoản không được phép đăng nhập hoặc bạn đã hủy đăng nhập.';
  if (message.includes('No matching state'))
    return 'Phiên đăng nhập đã hết hạn hoặc được mở ở tab khác. Vui lòng đăng nhập lại.';
  if (message.includes('Failed to fetch') || message.includes('NetworkError') || message.includes('timeout'))
    return 'Không kết nối được máy chủ xác thực. Kiểm tra mạng và thử lại.';
  return `Đăng nhập không thành công: ${message}`;
}

export function CallbackPage() {
  const { completeSignin, signIn } = useAuth();
  const navigate = useNavigate();
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    completeSignin(window.location.href)
      .then((to) => {
        if (alive) navigate(to, { replace: true });
      })
      .catch((e: unknown) => {
        if (alive) setError(describeSigninError(e));
      });
    return () => {
      alive = false;
    };
  }, [completeSignin, navigate]);

  if (error)
    return (
      <FullPageMessage
        eyebrow="Xác thực OAuth 2.0 thất bại"
        title="Đăng nhập không thành công"
        description={error}
        hint="Vì lý do bảo mật, mã xác thực PKCE chỉ có hiệu lực một lần trên cùng trình duyệt đã khởi tạo."
        action={<Button onClick={() => void signIn('/')}>Đăng nhập lại</Button>}
      />
    );
  return (
    <FullPageSpinner
      label="Đang hoàn tất đăng nhập…"
      subtitle="Đang trao đổi mã ủy quyền PKCE và nạp hồ sơ phân quyền của bạn."
      activeStep={2}
    />
  );
}
