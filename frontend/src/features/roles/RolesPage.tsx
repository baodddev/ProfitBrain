import { Link } from 'react-router';
import { errorMessage } from '@/api/errors';
import { Badge } from '@/components/ui/Badge';
import { PageHeader } from '@/components/ui/PageHeader';
import { Spinner } from '@/components/ui/Spinner';
import { Table, TBody, Td, Th, THead, Tr } from '@/components/ui/Table';
import { useRoles } from './api';

/** `/admin/roles` — vai trò hệ thống (chỉ xem) và vai trò riêng của tổ chức. */
export function RolesPage() {
  const roles = useRoles();
  return (
    <>
      <PageHeader
        title="Vai trò"
        description="Vai trò gom một tập quyền. Vai trò hệ thống cố định; tổ chức có thể tạo vai trò riêng."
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
        <Spinner />
      ) : roles.isError ? (
        <p role="alert" className="bg-danger-wash text-danger rounded-panel px-4 py-3 text-sm">
          {errorMessage(roles.error)}
        </p>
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
