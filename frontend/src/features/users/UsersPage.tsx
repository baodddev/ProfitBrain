import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { UserPlus, Users } from 'lucide-react';
import { useState } from 'react';
import { errorMessage } from '@/api/errors';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorBanner } from '@/components/ui/ErrorBanner';
import { PageHeader } from '@/components/ui/PageHeader';
import { Panel } from '@/components/ui/Panel';
import { Pagination } from '@/components/ui/Pagination';
import { SearchInput } from '@/components/ui/SearchInput';
import { TableSkeleton } from '@/components/ui/Skeleton';
import { Table, TBody, Td, Th, THead, Tr } from '@/components/ui/Table';
import { useMe } from '@/features/me/api';
import { initialsOf } from '@/features/me/permissionGroups';
import { formatDateTime, formatNumber } from '@/lib/format';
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
  const membersOnPage = users.data?.items ?? [];

  return (
    <>
      <PageHeader
        title="Thành viên"
        description="Mời thành viên, gán vai trò và khóa tài khoản trong tổ chức."
        actions={
          <Button onClick={() => setInviting(true)}>
            <UserPlus aria-hidden className="size-4" /> Mời thành viên
          </Button>
        }
        stats={
          users.data
            ? [
                {
                  label: search ? 'Kết quả tìm kiếm' : 'Tổng thành viên',
                  value: formatNumber(users.data.totalCount),
                },
                {
                  label: 'Đang hoạt động',
                  value: formatNumber(membersOnPage.filter((member) => member.status === 'Active').length),
                  detail: 'Trên trang này',
                },
                {
                  label: 'Đang chờ lời mời',
                  value: formatNumber(membersOnPage.filter((member) => member.status === 'Invited').length),
                  detail: 'Trên trang này',
                },
              ]
            : undefined
        }
      />
      <Panel
        title="Danh sách thành viên"
        actions={
          <SearchInput
            value={search}
            onSearch={setSearch}
            label="Tìm thành viên"
            placeholder="Tìm theo tên hoặc email"
          />
        }
      >
        {users.isPending ? (
          <TableSkeleton rows={5} columns={5} label="Đang tải danh sách thành viên…" />
        ) : users.isError ? (
          <ErrorBanner message={errorMessage(users.error)} onRetry={() => void users.refetch()} />
        ) : users.data.items.length === 0 ? (
          <EmptyState icon={Users} title="Không tìm thấy thành viên nào" />
        ) : (
          <div className="space-y-4">
            <Table stickyHeader scrollLabel="Bảng thành viên">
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
                      <div className="flex items-center gap-3">
                        <span
                          aria-hidden
                          className="bg-accent-wash text-accent-strong font-display grid size-9 shrink-0 place-items-center rounded-full text-xs font-semibold"
                        >
                          {initialsOf(u.fullName || u.email)}
                        </span>
                        <div className="min-w-0">
                          <div className="text-ink font-semibold [overflow-wrap:anywhere]">
                            {u.fullName || '—'}
                          </div>
                          <div className="text-muted text-caption [overflow-wrap:anywhere]">{u.email}</div>
                        </div>
                      </div>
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
      </Panel>
      <InviteUserDialog open={inviting} onOpenChange={setInviting} />
    </>
  );
}
