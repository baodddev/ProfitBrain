import { SearchX } from 'lucide-react';
import { Link } from 'react-router';
import { EmptyState } from '@/components/ui/EmptyState';

export function NotFoundPage() {
  return (
    <EmptyState
      icon={SearchX}
      title="Không tìm thấy trang"
      action={
        <Link to="/" className="text-sm font-medium text-brand-700 hover:underline">
          Về trang chủ
        </Link>
      }
    />
  );
}
