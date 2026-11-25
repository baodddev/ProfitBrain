import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Clock3, ShieldCheck } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { errorMessage } from '@/api/errors';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorBanner } from '@/components/ui/ErrorBanner';
import { PageHeader } from '@/components/ui/PageHeader';
import { TableSkeleton } from '@/components/ui/Skeleton';
import { Table, TBody, Td, Th, THead, Tr } from '@/components/ui/Table';
import { formatDateTime, formatNumber } from '@/lib/format';
import { listSessions, meKeys, revokeSession } from './api';
import type { Session } from './types';

export function SessionsPage() {
  const queryClient = useQueryClient();
  const sessions = useQuery({ queryKey: meKeys.sessions, queryFn: ({ signal }) => listSessions(signal) });
  const [target, setTarget] = useState<Session | null>(null);
  const ordered = [...(sessions.data ?? [])].sort((a, b) =>
    (b.createdAt ?? '').localeCompare(a.createdAt ?? ''),
  );
  const latest = ordered[0];
  const [latestDate, latestTime] = formatDateTime(latest?.createdAt).split(' ');
  const revoke = useMutation({
    mutationFn: (id: string) => revokeSession(id),
    onSuccess: async () => {
      toast.success('Đã thu hồi phiên đăng nhập');
      setTarget(null);
      await queryClient.invalidateQueries({ queryKey: meKeys.sessions });
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  return (
    <div className="max-w-5xl">
      <PageHeader
        title="Phiên đăng nhập"
        description="Xem và thu hồi quyền truy cập từ những phiên bạn đã đăng nhập."
      />
      <div className="mb-5 grid gap-3 sm:grid-cols-2">
        <section className="spotlight-surface rounded-panel px-5 py-5 sm:px-6">
          <h2 className="text-spotlight-muted flex items-center gap-2 text-sm">
            <ShieldCheck aria-hidden className="size-4" /> Phiên đang hoạt động
          </h2>
          <p className="font-display mt-2 text-3xl font-semibold">
            {sessions.data ? formatNumber(ordered.length) : '—'}
          </p>
        </section>
        <section className="rounded-panel border-rule bg-paper-2 border px-5 py-5 sm:px-6">
          <h2 className="text-muted flex items-center gap-2 text-sm">
            <Clock3 aria-hidden className="text-accent size-4" /> Đăng nhập gần nhất
          </h2>
          <time
            dateTime={latest?.createdAt ?? undefined}
            className="font-display text-ink mt-2 flex flex-wrap items-baseline gap-x-2 text-2xl font-semibold"
          >
            <span>{latestDate}</span>
            {latestTime && <span className="text-muted text-base">{latestTime}</span>}
          </time>
        </section>
      </div>
      <div className="mb-3">
        <h2 className="font-display text-ink text-lg font-semibold">Quyền truy cập theo phiên</h2>
        <p className="text-muted mt-1 text-sm">
          Sau khi thu hồi, phiên sẽ hết quyền truy cập trong tối đa 15 phút.
        </p>
      </div>
      {sessions.isPending ? (
        <TableSkeleton rows={3} columns={3} label="Đang tải danh sách phiên đăng nhập…" />
      ) : sessions.isError ? (
        <ErrorBanner message={errorMessage(sessions.error)} onRetry={() => void sessions.refetch()} />
      ) : sessions.data.length === 0 ? (
        <EmptyState title="Không có phiên nào đang hoạt động" />
      ) : (
        <Table stickyHeader scrollLabel="Danh sách phiên đăng nhập">
          <THead>
            <Tr>
              <Th>Bắt đầu</Th>
              <Th>Ứng dụng</Th>
              <Th className="text-right">Thao tác</Th>
            </Tr>
          </THead>
          <TBody>
            {ordered.map((s) => (
              <Tr key={s.id}>
                <Td className="text-ink whitespace-nowrap">
                  <span className="flex flex-wrap items-center gap-1.5">
                    <span>{formatDateTime(s.createdAt)}</span>
                    {s.id === latest?.id && s.createdAt && <Badge tone="info">Mới nhất</Badge>}
                  </span>
                </Td>
                <Td>{s.client ?? '—'}</Td>
                <Td className="py-2 text-right">
                  <Button
                    variant="ghost"
                    size="sm"
                    className="text-danger-strong"
                    onClick={() => setTarget(s)}
                  >
                    Thu hồi
                  </Button>
                </Td>
              </Tr>
            ))}
          </TBody>
        </Table>
      )}
      <ConfirmDialog
        open={target !== null}
        onOpenChange={(open) => !open && setTarget(null)}
        title="Thu hồi phiên đăng nhập?"
        description="Nếu đây là phiên của chính trình duyệt này, bạn sẽ phải đăng nhập lại khi token hết hạn."
        confirmLabel="Thu hồi"
        tone="danger"
        loading={revoke.isPending}
        onConfirm={() => target && revoke.mutate(target.id)}
      />
    </div>
  );
}
