import { SearchX } from 'lucide-react';
import { Link } from 'react-router';
import { EmptyState } from '@/components/ui/EmptyState';

export function NotFoundPage() {
  return (
    <EmptyState
      icon={SearchX}
      title="Không tìm thấy trang"
      action={
        <Link to="/" className="text-brand-700 text-sm font-medium hover:underline">
          Về trang chủ
        </Link>
      }
    />
  );
}
