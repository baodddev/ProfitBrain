import { RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { FullPageMessage } from '@/components/ui/FullPage';

/** Lỗi khi tải/vẽ route — hay gặp nhất là tab cũ xin chunk lazy đã bị xoá sau khi deploy bản mới. */
export function RouteError() {
  return (
    <FullPageMessage
      icon={RefreshCw}
      tone="warning"
      eyebrow="Cập nhật phiên bản"
      title="Không tải được trang"
      description="Có thể ứng dụng vừa được cập nhật. Tải lại trang để dùng phiên bản mới nhất."
      action={<Button onClick={() => window.location.reload()}>Tải lại trang</Button>}
    />
  );
}
