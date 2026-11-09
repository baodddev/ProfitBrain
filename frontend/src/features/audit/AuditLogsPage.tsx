import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { ScrollText } from 'lucide-react';
import { useSearchParams } from 'react-router';
import { errorMessage } from '@/api/errors';
import { Badge } from '@/components/ui/Badge';
import { CopyButton } from '@/components/ui/CopyButton';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorBanner } from '@/components/ui/ErrorBanner';
import { PageHeader } from '@/components/ui/PageHeader';
import { Pagination } from '@/components/ui/Pagination';
import { Select } from '@/components/ui/Select';
import { TableSkeleton } from '@/components/ui/Skeleton';
import { Table, TBody, Td, Th, THead, Tr } from '@/components/ui/Table';
import { formatDateTime, formatNumber } from '@/lib/format';
import { AUDIT_PAGE_SIZE, auditKeys, listAuditLogs } from './api';
import type { AuditLog } from './types';

const ACTION_LABELS: Record<string, string> = { 'analysis.query': 'Hỏi AI' };

/** `sql` của agent là mảng câu lệnh; chấp nhận cả chuỗi đơn, bỏ giá trị khác. */
function sqlOf(log: AuditLog): string[] {
  const sql = log.metadata.sql;
  const list = Array.isArray(sql) ? sql : [sql];
  return list.filter((q): q is string => typeof q === 'string' && q.length > 0);
}

/** `/admin/audit` — nhật ký thao tác của tổ chức, mới nhất trước, lọc theo hoạt động và phân trang trên URL. */
export function AuditLogsPage() {
  const [params, setParams] = useSearchParams();
  const page = Math.max(1, Math.floor(Number(params.get('page'))) || 1);
  const action = params.get('action') ?? '';

  const setPage = (nextPage: number) =>
    setParams(
      (prev) => {
        const p = new URLSearchParams(prev);
        if (nextPage > 1) p.set('page', String(nextPage));
        else p.delete('page');
        return p;
      },
      { replace: true },
    );

  const setAction = (nextAction: string) =>
    setParams(
      (prev) => {
        const p = new URLSearchParams(prev);
        if (nextAction) p.set('action', nextAction);
        else p.delete('action');
        p.delete('page');
        return p;
      },
      { replace: true },
    );

  const logs = useQuery({
    queryKey: auditKeys.list(page, action),
    queryFn: ({ signal }) => listAuditLogs(page, signal, action),
    placeholderData: keepPreviousData,
  });

  return (
    <>
      <PageHeader
        title="Nhật ký"
        description="Các câu hỏi AI đã chạy trên dữ liệu của tổ chức, kèm SQL."
        stats={
          logs.data ? [{ label: 'Tổng số bản ghi', value: formatNumber(logs.data.totalCount) }] : undefined
        }
      />
      <div className="rounded-panel border-rule/80 bg-paper-2 shadow-lift mb-5 flex flex-wrap items-center justify-between gap-3 border px-4 py-3">
        <label className="flex items-center gap-2.5 text-sm">
          <span className="text-muted font-medium">Hoạt động</span>
          <Select
            aria-label="Lọc theo hoạt động"
            value={action}
            onChange={(e) => setAction(e.target.value)}
            className="w-48"
          >
            <option value="">Tất cả hoạt động</option>
            <option value="analysis.query">Hỏi AI</option>
          </Select>
        </label>
        <span className="text-muted text-xs">
          Lưu vết toàn bộ truy vấn SQL do AI Agent khởi tạo trên kho dữ liệu tổ chức
        </span>
      </div>
      {logs.isPending ? (
        <TableSkeleton rows={5} columns={4} label="Đang tải nhật ký…" />
      ) : logs.isError ? (
        <ErrorBanner message={errorMessage(logs.error)} onRetry={() => void logs.refetch()} />
      ) : logs.data.items.length === 0 ? (
        <EmptyState icon={ScrollText} title="Chưa có hoạt động nào" />
      ) : (
        <div className="space-y-4">
          <Table>
            <THead>
              <Tr>
                <Th>Thời gian</Th>
                <Th>Người dùng</Th>
                <Th>Hoạt động</Th>
                <Th>Nội dung</Th>
              </Tr>
            </THead>
            <TBody>
              {logs.data.items.map((log) => {
                const question = log.metadata.question;
                const sql = sqlOf(log);
                return (
                  <Tr key={log.id}>
                    <Td className="whitespace-nowrap">{formatDateTime(log.createdAt)}</Td>
                    <Td>{log.userEmail ?? <span className="text-muted">Người dùng đã xoá</span>}</Td>
                    <Td className="whitespace-nowrap">
                      <Badge tone={log.action === 'analysis.query' ? 'info' : 'neutral'}>
                        {ACTION_LABELS[log.action] ?? log.action}
                      </Badge>
                    </Td>
                    <Td className="max-w-xl">
                      <p className="text-ink line-clamp-2">
                        {typeof question === 'string' && question ? question : '—'}
                      </p>
                      {sql.length > 0 && (
                        <details className="mt-1">
                          <summary className="text-muted cursor-pointer text-sm">Xem SQL</summary>
                          {sql.map((q, k) => (
                            <div key={k} className="bg-paper-3 rounded-control mt-2 overflow-hidden">
                              <div className="flex items-center justify-between px-3 pt-1.5">
                                <span className="text-muted text-label">SQL</span>
                                <CopyButton text={q} label="Sao chép SQL" />
                              </div>
                              <pre
                                tabIndex={0}
                                className="text-ink-2 overflow-x-auto px-3 pb-3 font-mono text-[13px]"
                              >
                                {q}
                              </pre>
                            </div>
                          ))}
                        </details>
                      )}
                    </Td>
                  </Tr>
                );
              })}
            </TBody>
          </Table>
          <Pagination
            page={page}
            pageSize={AUDIT_PAGE_SIZE}
            totalCount={logs.data.totalCount}
            onPageChange={setPage}
          />
        </div>
      )}
    </>
  );
}
