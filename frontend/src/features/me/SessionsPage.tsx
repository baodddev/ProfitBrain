import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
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
    <div className="max-w-3xl">
      <PageHeader
        title="Phiên đăng nhập"
        stats={[
          { label: 'Phiên đang hoạt động', value: sessions.data ? formatNumber(sessions.data.length) : '—' },
          { label: 'Phút hiệu lực token sau thu hồi', value: '≤ 15' },
        ]}
        description="Mỗi lần đăng nhập (kể cả tải lại trang) tạo một phiên. Thu hồi phiên sẽ chặn làm mới token của phiên đó; token đang dùng còn hiệu lực tối đa 15 phút."
      />
      <div className="rounded-panel border-rule/80 bg-paper-2 shadow-lift mb-5 flex items-center justify-between gap-3 border px-4 py-3 text-xs">
        <span className="text-ink-2">
          Bảo mật OAuth 2.0 PKCE: Access token chỉ lưu trong bộ nhớ RAM của tab trình duyệt, không lưu trong
          localStorage hay sessionStorage.
        </span>
        <Badge tone="info">PKCE In-Memory</Badge>
      </div>
      {sessions.isPending ? (
        <TableSkeleton rows={3} columns={3} label="Đang tải danh sách phiên đăng nhập…" />
      ) : sessions.isError ? (
        <ErrorBanner message={errorMessage(sessions.error)} onRetry={() => void sessions.refetch()} />
      ) : sessions.data.length === 0 ? (
        <EmptyState title="Không có phiên nào đang hoạt động" />
      ) : (
        <Table>
          <THead>
            <Tr>
              <Th>Bắt đầu</Th>
              <Th>Ứng dụng</Th>
              <Th className="text-right">Thao tác</Th>
            </Tr>
          </THead>
          <TBody>
            {sessions.data.map((s, i) => (
              <Tr key={s.id}>
                <Td className="text-ink whitespace-nowrap">
                  <span className="inline-flex items-center gap-2">
                    <span>{formatDateTime(s.createdAt)}</span>
                    {i === 0 && <Badge tone="info">Mới nhất</Badge>}
                  </span>
                </Td>
                <Td>{s.client ?? '—'}</Td>
                <Td className="py-2 text-right">
                  <Button variant="secondary" size="sm" onClick={() => setTarget(s)}>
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
