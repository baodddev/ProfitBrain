import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { ScrollText } from 'lucide-react';
import { errorMessage } from '@/api/errors';
import { EmptyState } from '@/components/ui/EmptyState';
import { PageHeader } from '@/components/ui/PageHeader';
import { Pagination } from '@/components/ui/Pagination';
import { Spinner } from '@/components/ui/Spinner';
import { Table, TBody, Td, Th, THead, Tr } from '@/components/ui/Table';
import { formatDateTime } from '@/lib/format';
import { useListParams } from '@/lib/useListParams';
import { AUDIT_PAGE_SIZE, auditKeys, listAuditLogs } from './api';
import type { AuditLog } from './types';

const ACTION_LABELS: Record<string, string> = { 'analysis.query': 'Hỏi AI' };

/** `sql` của agent là mảng câu lệnh; chấp nhận cả chuỗi đơn, bỏ giá trị khác. */
function sqlOf(log: AuditLog): string[] {
  const sql = log.metadata.sql;
  const list = Array.isArray(sql) ? sql : [sql];
  return list.filter((q): q is string => typeof q === 'string' && q.length > 0);
}

/** `/admin/audit` — nhật ký thao tác của tổ chức, mới nhất trước, phân trang trên URL. */
export function AuditLogsPage() {
  const { page, setPage } = useListParams();
  const logs = useQuery({
    queryKey: auditKeys.list(page),
    queryFn: ({ signal }) => listAuditLogs(page, signal),
    placeholderData: keepPreviousData,
  });

  return (
    <>
      <PageHeader title="Nhật ký" description="Các câu hỏi AI đã chạy trên dữ liệu của tổ chức, kèm SQL." />
      {logs.isPending ? (
        <Spinner />
      ) : logs.isError ? (
        <p role="alert" className="bg-danger-wash text-danger rounded-panel px-4 py-3 text-sm">
          {errorMessage(logs.error)}
        </p>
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
                    <Td className="whitespace-nowrap">{ACTION_LABELS[log.action] ?? log.action}</Td>
                    <Td className="max-w-xl">
                      <p className="text-ink line-clamp-2">
                        {typeof question === 'string' && question ? question : '—'}
                      </p>
                      {sql.length > 0 && (
                        <details className="mt-1">
                          <summary className="text-muted cursor-pointer text-sm">Xem SQL</summary>
                          {sql.map((q, k) => (
                            <pre
                              key={k}
                              className="bg-paper-3 text-ink-2 rounded-control mt-2 overflow-x-auto p-3 font-mono text-[13px]"
                            >
                              {q}
                            </pre>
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
