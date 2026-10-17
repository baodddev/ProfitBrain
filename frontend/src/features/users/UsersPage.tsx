import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Users } from 'lucide-react';
import { useState } from 'react';
import { errorMessage } from '@/api/errors';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { PageHeader } from '@/components/ui/PageHeader';
import { Pagination } from '@/components/ui/Pagination';
import { SearchInput } from '@/components/ui/SearchInput';
import { Spinner } from '@/components/ui/Spinner';
import { Table, TBody, Td, Th, THead, Tr } from '@/components/ui/Table';
import { useMe } from '@/features/me/api';
import { formatDateTime } from '@/lib/format';
import { useListParams } from '@/lib/useListParams';
import { listUsers, userKeys, USERS_PAGE_SIZE } from './api';
import { InviteUserDialog } from './InviteUserDialog';
import { UserActions } from './UserActions';
import { UserStatusBadge } from './UserStatusBadge';

/** `/admin/users` — thành viên của tổ chức (tìm kiếm + phân trang theo URL), mời, gán vai trò, khóa. */
export function UsersPage() {
  const { page, search, setPage, setSearch } = useListParams();
  const { data: me } = useMe();
  const [inviting, setInviting] = useState(false);
  const users = useQuery({
    queryKey: userKeys.list({ page, search }),
    queryFn: ({ signal }) => listUsers({ page, search }, signal),
    placeholderData: keepPreviousData,
  });

  return (
    <>
      <PageHeader
        title="Thành viên"
        description="Mời thành viên, gán vai trò và khóa tài khoản trong tổ chức."
        actions={<Button onClick={() => setInviting(true)}>Mời thành viên</Button>}
      />
      <div className="mb-5">
        <SearchInput
          value={search}
          onSearch={setSearch}
          label="Tìm thành viên"
          placeholder="Tìm theo tên hoặc email"
        />
      </div>
      {users.isPending ? (
        <Spinner />
      ) : users.isError ? (
        <p role="alert" className="bg-danger-wash text-danger rounded-panel px-4 py-3 text-sm">
          {errorMessage(users.error)}
        </p>
      ) : users.data.items.length === 0 ? (
        <EmptyState icon={Users} title="Không tìm thấy thành viên nào" />
      ) : (
        <div className="space-y-4">
          <Table>
            <THead>
              <Tr>
                <Th>Thành viên</Th>
                <Th>Vai trò</Th>
                <Th>Trạng thái</Th>
                <Th>Ngày tạo</Th>
                <Th className="text-right">Thao tác</Th>
              </Tr>
            </THead>
            <TBody>
              {users.data.items.map((u) => (
                <Tr key={u.id}>
                  <Td>
                    <div className="text-ink font-medium">{u.fullName || '—'}</div>
                    <div className="text-muted text-label">{u.email}</div>
                  </Td>
                  <Td>
                    <div className="flex flex-wrap gap-1">
                      {u.roles.map((r) => (
                        <Badge key={r}>{r}</Badge>
                      ))}
                    </div>
                  </Td>
                  <Td>
                    <UserStatusBadge status={u.status} />
                  </Td>
                  <Td className="whitespace-nowrap">{formatDateTime(u.createdAt)}</Td>
                  <Td className="text-right">
                    <UserActions user={u} currentUserId={me?.id ?? ''} />
                  </Td>
                </Tr>
              ))}
            </TBody>
          </Table>
          <Pagination
            page={page}
            pageSize={USERS_PAGE_SIZE}
            totalCount={users.data.totalCount}
            onPageChange={setPage}
          />
        </div>
      )}
      <InviteUserDialog open={inviting} onOpenChange={setInviting} />
    </>
  );
}
