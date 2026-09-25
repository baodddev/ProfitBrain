import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useLocation } from 'react-router';
import { Button } from '@/components/ui/Button';
import { FullPageMessage, FullPageSpinner } from '@/components/ui/FullPage';
import { useAuth } from './authContext';

export function RequireAuth({ children }: { children: ReactNode }) {
  const { status, signIn } = useAuth();
  const location = useLocation();
  const started = useRef(false);
  const [attempt, setAttempt] = useState(0);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (status !== 'anonymous' || started.current) return;
    started.current = true;
    signIn(location.pathname + location.search + location.hash).catch(() => {
      started.current = false;
      setFailed(true);
    });
  }, [status, signIn, location, attempt]);

  if (failed)
    return (
      <FullPageMessage
        title="Không thể đăng nhập"
        description="Không mở được trang đăng nhập. Kiểm tra kết nối tới máy chủ xác thực rồi thử lại."
        action={
          <Button
            onClick={() => {
              setFailed(false);
              setAttempt((n) => n + 1);
            }}
          >
            Thử lại
          </Button>
        }
      />
    );
  if (status === 'signingOut') return <FullPageSpinner label="Đang đăng xuất…" />;
  if (status !== 'authenticated') return <FullPageSpinner label="Đang chuyển tới trang đăng nhập…" />;
  return children;
}
