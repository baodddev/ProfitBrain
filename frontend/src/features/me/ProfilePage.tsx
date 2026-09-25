import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { useForm } from 'react-hook-form';
import { toast } from 'sonner';
import { z } from 'zod';
import { errorMessage } from '@/api/errors';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Field } from '@/components/ui/Field';
import { Input } from '@/components/ui/Input';
import { PageHeader } from '@/components/ui/PageHeader';
import { Panel } from '@/components/ui/Panel';
import { Spinner } from '@/components/ui/Spinner';
import { applyServerErrors } from '@/lib/formErrors';
import { meKeys, updateProfile, useMe } from './api';
import type { Me } from './types';

const schema = z.object({
  fullName: z.string().trim().min(1, 'Họ tên không được để trống').max(200, 'Họ tên tối đa 200 ký tự'),
});
type FormValues = z.infer<typeof schema>;

export function ProfilePage() {
  const { data: me } = useMe();
  return (
    <div className="max-w-3xl">
      <PageHeader title="Hồ sơ" />
      {me ? <ProfileForm me={me} /> : <Spinner />}
    </div>
  );
}

function ProfileForm({ me }: { me: Me }) {
  const queryClient = useQueryClient();
  const form = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: { fullName: me.fullName },
  });
  const save = useMutation({
    mutationFn: (values: FormValues) => updateProfile(values.fullName),
    onSuccess: async () => {
      toast.success('Đã lưu hồ sơ');
      await queryClient.invalidateQueries({ queryKey: meKeys.me });
    },
    onError: (e) => {
      if (!applyServerErrors(e, form.setError, ['fullName'])) toast.error(errorMessage(e));
    },
  });

  return (
    <div className="space-y-6">
      <Panel title="Tài khoản" description="Vai trò do Admin của tổ chức cấp.">
        <dl className="divide-rule -my-3 divide-y text-sm">
          <InfoRow label="Email">
            <span className="font-mono text-[13px] [overflow-wrap:anywhere]">{me.email}</span>
          </InfoRow>
          <InfoRow label="Tổ chức">
            <span className="flex flex-wrap items-center gap-2">
              {me.tenant.name} <Badge tone="info">{me.tenant.plan}</Badge>
            </span>
          </InfoRow>
          <InfoRow label="Vai trò">
            <span className="flex flex-wrap gap-1.5">
              {me.roles.map((r) => (
                <Badge key={r}>{r}</Badge>
              ))}
            </span>
          </InfoRow>
        </dl>
      </Panel>
      <Panel title="Tên hiển thị">
        <form
          onSubmit={form.handleSubmit((v) => save.mutate(v))}
          className="flex flex-col gap-4 sm:flex-row sm:items-start"
          noValidate
        >
          <div className="min-w-0 flex-1">
            <Field label="Họ tên" htmlFor="fullName" error={form.formState.errors.fullName?.message} required>
              <Input
                id="fullName"
                aria-invalid={!!form.formState.errors.fullName}
                {...form.register('fullName')}
              />
            </Field>
          </div>
          <Button type="submit" loading={save.isPending} className="sm:mt-[1.625rem]">
            Lưu thay đổi
          </Button>
        </form>
      </Panel>
    </div>
  );
}

function InfoRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid gap-1 py-3 sm:grid-cols-[9rem_minmax(0,1fr)] sm:gap-4">
      <dt className="text-label text-muted pt-0.5 font-mono uppercase">{label}</dt>
      <dd className="text-ink">{children}</dd>
    </div>
  );
}
