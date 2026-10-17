import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { useForm } from 'react-hook-form';
import { toast } from 'sonner';
import { z } from 'zod';
import { ApiError, errorMessage } from '@/api/errors';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { Field } from '@/components/ui/Field';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { useRoles } from '@/features/roles/api';
import { applyServerErrors } from '@/lib/formErrors';
import { formatDateTime } from '@/lib/format';
import { inviteUser, userKeys } from './api';

const schema = z.object({
  email: z.string().trim().min(1, 'Email không hợp lệ').max(256).email('Email không hợp lệ'),
  roleId: z.string().min(1, 'Chọn vai trò'),
});
type FormValues = z.infer<typeof schema>;

export function InviteUserDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const queryClient = useQueryClient();
  const roles = useRoles(open);
  const form = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: { email: '', roleId: '' },
  });

  // Vai trò mặc định: Viewer (ít quyền nhất) khi danh sách vai trò đã tải.
  useEffect(() => {
    const viewer = roles.data?.find((r) => r.name === 'Viewer') ?? roles.data?.[0];
    if (viewer && !form.getValues('roleId')) form.setValue('roleId', viewer.id);
  }, [roles.data, form]);

  const invite = useMutation({
    mutationFn: inviteUser,
    onSuccess: async (inv) => {
      toast.success(`Đã gửi lời mời tới ${inv.email}. Lời mời hết hạn lúc ${formatDateTime(inv.expiresAt)}.`);
      form.reset({ email: '', roleId: form.getValues('roleId') });
      onOpenChange(false);
      await queryClient.invalidateQueries({ queryKey: userKeys.all });
    },
    onError: (e) => {
      if (e instanceof ApiError && e.status === 409)
        return form.setError('email', { message: errorMessage(e) });
      if (!applyServerErrors(e, form.setError, ['email', 'roleId'])) toast.error(errorMessage(e));
    },
  });

  const { errors } = form.formState;
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title="Mời thành viên"
      description="Người được mời nhận email có link đăng ký, hiệu lực 72 giờ."
    >
      <form onSubmit={form.handleSubmit((v) => invite.mutate(v))} className="space-y-4" noValidate>
        <Field label="Email" htmlFor="invite-email" error={errors.email?.message} required>
          <Input
            id="invite-email"
            type="email"
            autoComplete="off"
            aria-invalid={!!errors.email}
            {...form.register('email')}
          />
        </Field>
        <Field label="Vai trò" htmlFor="invite-role" error={errors.roleId?.message} required>
          <Select id="invite-role" disabled={roles.isPending} {...form.register('roleId')}>
            {roles.data?.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
              </option>
            ))}
          </Select>
        </Field>
        <div className="flex justify-end gap-2 pt-2">
          <Button variant="secondary" onClick={() => onOpenChange(false)}>
            Hủy
          </Button>
          <Button type="submit" loading={invite.isPending}>
            Gửi lời mời
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
