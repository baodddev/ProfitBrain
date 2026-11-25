import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { ErrorBanner } from './ErrorBanner';

describe('ErrorBanner', () => {
  it('hiện thông báo lỗi và gọi onRetry khi bấm Thử lại', async () => {
    const onRetry = vi.fn();
    render(<ErrorBanner message="Không tải được dữ liệu." onRetry={onRetry} />);
    expect(screen.getByRole('alert')).toHaveTextContent('Không tải được dữ liệu.');
    await userEvent.click(screen.getByRole('button', { name: 'Thử lại' }));
    expect(onRetry).toHaveBeenCalledOnce();
  });

  it('ẩn nút Thử lại khi không truyền onRetry', () => {
    render(<ErrorBanner message="Lỗi mạng" />);
    expect(screen.getByRole('alert')).toHaveTextContent('Lỗi mạng');
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });
});
