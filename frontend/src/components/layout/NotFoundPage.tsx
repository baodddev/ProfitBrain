import { SearchX } from 'lucide-react';
import { Link } from 'react-router';
import { EmptyState } from '@/components/ui/EmptyState';

export function NotFoundPage() {
  return (
    <EmptyState
      icon={SearchX}
      eyebrow="Mã lỗi 404"
      title="Không tìm thấy trang"
      description="Đường dẫn bạn truy cập không tồn tại hoặc đã được di chuyển sang phân hệ khác trong ProfitBrain."
      action={
        <Link
          to="/"
          className="bg-accent text-accent-ink hover:bg-accent-strong focus-visible:outline-focus rounded-control inline-flex h-9 items-center px-3.5 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2"
        >
          Về trang chủ
        </Link>
      }
    />
  );
}
