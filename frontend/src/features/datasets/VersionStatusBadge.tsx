import { Badge } from '@/components/ui/Badge';
import { STATUS_LABELS } from './status';
import type { DatasetVersionStatus } from './types';

export function VersionStatusBadge({ status }: { status: DatasetVersionStatus }) {
  const { label, tone } = STATUS_LABELS[status];
  return <Badge tone={tone}>{label}</Badge>;
}
