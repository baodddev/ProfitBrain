import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { toast } from 'sonner';
import { errorMessage } from '@/api/errors';
import { Button } from '@/components/ui/Button';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { setUserStatus, userKeys } from './api';
import { AssignRolesDialog } from './AssignRolesDialog';
import type { UserItem } from './types';

/** Thao tác trên một dòng thành viên: gán vai trò, khóa/mở khóa (không tự khóa chính mình). */
export function UserActions({ user, currentUserId }: { user: UserItem; currentUserId: string }) {
  const queryClient = useQueryClient();
  const [assigning, setAssigning] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const isSelf = user.id === currentUserId;
  const locking = user.status !== 'Locked';
  const name = user.fullName || user.email;

  const changeStatus = useMutation({
    mutationFn: () => setUserStatus(user.id, locking ? 'Locked' : 'Active'),
    onSuccess: async () => {
      toast.success(locking ? `Đã khóa tài khoản ${name}` : `Đã mở khóa tài khoản ${name}`);
      setConfirming(false);
      await queryClient.invalidateQueries({ queryKey: userKeys.all });
    },
    onError: (e) => {
      setConfirming(false);
      toast.error(errorMessage(e));
    },
  });

  return (
    <div className="flex justify-end gap-2">
      <Button variant="secondary" size="sm" onClick={() => setAssigning(true)}>
        Gán vai trò
      </Button>
      {user.status !== 'Invited' && (
        <Button
          variant={locking ? 'ghost' : 'secondary'}
          size="sm"
          disabled={isSelf}
          title={isSelf ? 'Không thể tự khóa chính mình' : undefined}
          onClick={() => setConfirming(true)}
        >
          {locking ? 'Khóa' : 'Mở khóa'}
        </Button>
      )}
      <AssignRolesDialog user={assigning ? user : null} onOpenChange={(open) => setAssigning(open)} />
      <ConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        title={locking ? `Khóa tài khoản ${name}?` : `Mở khóa tài khoản ${name}?`}
        description={
          locking
            ? 'Người này bị đăng xuất khỏi mọi thiết bị. Token đang dùng còn hiệu lực tối đa 15 phút.'
            : 'Người này đăng nhập lại được ngay.'
        }
        confirmLabel={locking ? 'Khóa tài khoản' : 'Mở khóa'}
        tone={locking ? 'danger' : 'primary'}
        loading={changeStatus.isPending}
        onConfirm={() => changeStatus.mutate()}
      />
    </div>
  );
}
