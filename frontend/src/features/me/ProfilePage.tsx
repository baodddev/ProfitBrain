import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { toast } from 'sonner';
import { z } from 'zod';
import { errorMessage } from '@/api/errors';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Field } from '@/components/ui/Field';
import { Input } from '@/components/ui/Input';
import { PageHeader } from '@/components/ui/PageHeader';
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
    <div className="max-w-2xl">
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
    <div className="space-y-6 rounded-xl border border-slate-200 bg-white p-6">
      <dl className="grid gap-4 text-sm sm:grid-cols-2">
        <div>
          <dt className="text-slate-500">Email</dt>
          <dd className="font-medium">{me.email}</dd>
        </div>
        <div>
          <dt className="text-slate-500">Tổ chức</dt>
          <dd className="font-medium">
            {me.tenant.name} <Badge tone="info">{me.tenant.plan}</Badge>
          </dd>
        </div>
        <div className="sm:col-span-2">
          <dt className="text-slate-500">Vai trò</dt>
          <dd className="mt-1 flex flex-wrap gap-1">
            {me.roles.map((r) => (
              <Badge key={r}>{r}</Badge>
            ))}
          </dd>
        </div>
      </dl>
      <form onSubmit={form.handleSubmit((v) => save.mutate(v))} className="space-y-4" noValidate>
        <Field label="Họ tên" htmlFor="fullName" error={form.formState.errors.fullName?.message} required>
          <Input
            id="fullName"
            aria-invalid={!!form.formState.errors.fullName}
            {...form.register('fullName')}
          />
        </Field>
        <Button type="submit" loading={save.isPending}>
          Lưu thay đổi
        </Button>
      </form>
    </div>
  );
}
