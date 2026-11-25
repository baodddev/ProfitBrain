import { Link } from 'react-router';
import { errorMessage } from '@/api/errors';
import { Badge } from '@/components/ui/Badge';
import { ErrorBanner } from '@/components/ui/ErrorBanner';
import { PageHeader } from '@/components/ui/PageHeader';
import { TableSkeleton } from '@/components/ui/Skeleton';
import { Table, TBody, Td, Th, THead, Tr } from '@/components/ui/Table';
import { formatNumber } from '@/lib/format';
import { useRoles } from './api';

/** `/admin/roles` — vai trò hệ thống (chỉ xem) và vai trò riêng của tổ chức. */
export function RolesPage() {
  const roles = useRoles();
  const customCount = roles.data?.filter((r) => !r.isSystem).length ?? 0;

  return (
    <>
      <PageHeader
        title="Vai trò"
        description="Vai trò gom một tập quyền. Vai trò hệ thống cố định; tổ chức có thể tạo vai trò riêng."
        stats={
          roles.data
            ? [
                { label: 'Tổng số vai trò', value: formatNumber(roles.data.length) },
                { label: 'Vai trò tùy chỉnh', value: formatNumber(customCount) },
              ]
            : undefined
        }
        actions={
          <Link
            to="/admin/roles/new"
            className="bg-accent text-accent-ink hover:bg-accent-strong rounded-control inline-flex h-10 items-center px-4 text-sm font-medium transition-colors duration-150"
          >
            Tạo vai trò
          </Link>
        }
      />
      {roles.isPending ? (
        <TableSkeleton rows={4} columns={3} label="Đang tải danh sách vai trò…" />
      ) : roles.isError ? (
        <ErrorBanner message={errorMessage(roles.error)} onRetry={() => void roles.refetch()} />
      ) : (
        <Table>
          <THead>
            <Tr>
              <Th>Tên</Th>
              <Th>Mô tả</Th>
              <Th className="text-right">Quyền</Th>
            </Tr>
          </THead>
          <TBody>
            {roles.data.map((r) => (
              <Tr key={r.id}>
                <Td>
                  <span className="flex flex-wrap items-center gap-2">
                    <Link
                      to={`/admin/roles/${r.id}`}
                      className="text-ink hover:text-accent font-medium underline-offset-4 hover:underline"
                    >
                      {r.name}
                    </Link>
                    {r.isSystem && <Badge>Hệ thống</Badge>}
                  </span>
                </Td>
                <Td>{r.description ?? '—'}</Td>
                <Td className="text-right whitespace-nowrap">{r.permissions.length} quyền</Td>
              </Tr>
            ))}
          </TBody>
        </Table>
      )}
    </>
  );
}
