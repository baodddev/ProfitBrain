import { Badge, type BadgeTone } from '@/components/ui/Badge';
import type { UserStatus } from './types';

const LABELS: Record<UserStatus, { label: string; tone: BadgeTone }> = {
  Active: { label: 'Hoạt động', tone: 'success' },
  Locked: { label: 'Đã khóa', tone: 'danger' },
  Invited: { label: 'Chờ nhận lời mời', tone: 'warning' },
};

export function UserStatusBadge({ status }: { status: UserStatus }) {
  const { label, tone } = LABELS[status];
  return <Badge tone={tone}>{label}</Badge>;
}
