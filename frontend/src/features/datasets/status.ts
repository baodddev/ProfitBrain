import type { BadgeTone } from '@/components/ui/Badge';
import type { DatasetVersionStatus } from './types';

export const STATUS_LABELS: Record<DatasetVersionStatus, { label: string; tone: BadgeTone }> = {
  Pending: { label: 'Đang chờ', tone: 'neutral' },
  Analyzing: { label: 'Đang phân tích', tone: 'info' },
  AwaitingMapping: { label: 'Chờ ghép cột', tone: 'warning' },
  Importing: { label: 'Đang nhập', tone: 'info' },
  Ready: { label: 'Hoàn tất', tone: 'success' },
  Failed: { label: 'Lỗi', tone: 'danger' },
};
