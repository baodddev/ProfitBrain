import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { toast } from 'sonner';
import { ApiError, errorMessage } from '@/api/errors';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Checkbox } from '@/components/ui/Checkbox';
import { Dialog } from '@/components/ui/Dialog';
import { Spinner } from '@/components/ui/Spinner';
import { useRoles } from '@/features/roles/api';
import type { Role } from '@/features/roles/types';
import { assignRoles, userKeys } from './api';
import type { UserItem } from './types';

export function AssignRolesDialog({
  user,
  onOpenChange,
}: {
  user: UserItem | null;
  onOpenChange: (open: boolean) => void;
}) {
  const roles = useRoles(user !== null);
  return (
    <Dialog open={user !== null} onOpenChange={onOpenChange} title="Gán vai trò" description={user?.email}>
      {user && roles.data ? (
        <AssignRolesForm key={user.id} user={user} roles={roles.data} onDone={() => onOpenChange(false)} />
      ) : roles.isError ? (
        <p role="alert" className="text-danger text-sm">
          {errorMessage(roles.error)}
        </p>
      ) : (
        <Spinner />
      )}
    </Dialog>
  );
}

function AssignRolesForm({ user, roles, onDone }: { user: UserItem; roles: Role[]; onDone: () => void }) {
  const queryClient = useQueryClient();
  // UserDto trả tên vai trò; API gán vai trò cần id. Tên là duy nhất trong tenant (quyết định #6 backend).
  const [selected, setSelected] = useState(
    () => new Set(roles.filter((r) => user.roles.includes(r.name)).map((r) => r.id)),
  );
  const [error, setError] = useState<string | null>(null);

  const save = useMutation({
    mutationFn: () => assignRoles(user.id, [...selected]),
    onSuccess: async () => {
      toast.success(`Đã cập nhật vai trò của ${user.fullName || user.email}`);
      onDone();
      await queryClient.invalidateQueries({ queryKey: userKeys.all });
    },
    onError: (e) =>
      setError(
        e instanceof ApiError && e.status === 400
          ? (Object.values(e.fieldErrors)[0]?.[0] ?? errorMessage(e))
          : errorMessage(e),
      ),
  });

  const toggle = (id: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (selected.size === 0) return setError('Phải chọn ít nhất một vai trò');
        setError(null);
        save.mutate();
      }}
      className="space-y-4"
    >
      <fieldset className="space-y-2.5">
        <legend className="sr-only">Vai trò</legend>
        {roles.map((r) => {
          const isChecked = selected.has(r.id);
          return (
            <div
              key={r.id}
              className={
                isChecked
                  ? 'rounded-control border-accent/40 bg-accent-wash/25 space-y-1 border p-3'
                  : 'rounded-control border-rule/80 bg-paper/55 space-y-1 border p-3'
              }
            >
              <div className="flex items-center justify-between gap-2">
                <Checkbox label={r.name} checked={isChecked} onChange={() => toggle(r.id)} />
                {r.isSystem && <Badge>Hệ thống</Badge>}
              </div>
              {r.description && <p className="text-muted text-label pl-6">{r.description}</p>}
            </div>
          );
        })}
      </fieldset>
      {error && (
        <p role="alert" className="text-danger text-sm">
          {error}
        </p>
      )}
      <p className="text-muted text-label">Đổi vai trò sẽ đăng xuất người này khỏi mọi thiết bị.</p>
      <div className="flex justify-end gap-2">
        <Button variant="secondary" onClick={onDone}>
          Hủy
        </Button>
        <Button type="submit" loading={save.isPending}>
          Lưu vai trò
        </Button>
      </div>
    </form>
  );
}
