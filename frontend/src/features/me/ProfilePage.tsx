import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Check } from 'lucide-react';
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
import { cn } from '@/lib/cn';
import { applyServerErrors } from '@/lib/formErrors';
import { meKeys, updateProfile, useMe } from './api';
import { initialsOf, PERMISSION_GROUPS } from './permissionGroups';
import type { Me } from './types';

const schema = z.object({
  fullName: z.string().trim().min(1, 'Họ tên không được để trống').max(200, 'Họ tên tối đa 200 ký tự'),
});
type FormValues = z.infer<typeof schema>;

export function ProfilePage() {
  const { data: me } = useMe();
  const granted = me
    ? PERMISSION_GROUPS.flatMap((g) => g.items).filter((p) => me.permissions.includes(p.code))
    : [];
  const total = PERMISSION_GROUPS.reduce((n, g) => n + g.items.length, 0);
  return (
    <div className="max-w-6xl">
      <PageHeader
        title="Hồ sơ"
        stats={
          me
            ? [
                { label: 'Quyền được cấp', value: `${granted.length}/${total}` },
                { label: 'Vai trò', value: me.roles.length },
              ]
            : undefined
        }
      />
      {me ? <ProfileContent me={me} /> : <Spinner />}
    </div>
  );
}

function ProfileContent({ me }: { me: Me }) {
  return (
    <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,0.85fr)_minmax(0,1.35fr)]">
      <div className="min-w-0 space-y-5">
        <IdentityCard me={me} />
        <ProfileForm me={me} />
      </div>
      <Panel
        title="Quyền truy cập"
        description="Tổng hợp từ các vai trò của bạn. Chỉ Admin của tổ chức thay đổi được."
      >
        <div className="grid gap-4 sm:grid-cols-2">
          {PERMISSION_GROUPS.map((group) => (
            <div key={group.title} className="rounded-panel border-rule/80 bg-paper/55 border p-4">
              <h3 className="text-ink border-rule/60 mb-2.5 border-b pb-2 font-semibold">{group.title}</h3>
              <ul className="space-y-1">
                {group.items.map((item) => (
                  <PermissionRow
                    key={item.code}
                    label={item.label}
                    code={item.code}
                    granted={me.permissions.includes(item.code)}
                  />
                ))}
              </ul>
            </div>
          ))}
        </div>
      </Panel>
    </div>
  );
}

function IdentityCard({ me }: { me: Me }) {
  return (
    <section
      aria-label="Thông tin tài khoản"
      className="rounded-panel border-rule/80 bg-paper-2 shadow-lift grid gap-5 border p-5 sm:grid-cols-[auto_minmax(0,1fr)] sm:items-center sm:p-6"
    >
      <span
        aria-hidden
        className="rounded-panel bg-accent-wash text-accent-strong font-display grid size-16 place-items-center text-2xl font-semibold"
      >
        {initialsOf(me.fullName)}
      </span>
      <div className="min-w-0">
        <p className="font-display text-ink text-2xl font-semibold tracking-tight [overflow-wrap:anywhere]">
          {me.fullName}
        </p>
        <p className="text-muted mt-0.5 text-sm [overflow-wrap:anywhere]">{me.email}</p>
        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
          <span className="text-ink-2 flex items-center gap-2">
            {me.tenant.name} <Badge tone="info">{me.tenant.plan}</Badge>
          </span>
          <span className="flex flex-wrap gap-1.5">
            {me.roles.map((r) => (
              <Badge key={r}>{r}</Badge>
            ))}
          </span>
        </div>
      </div>
    </section>
  );
}

function PermissionRow({ label, code, granted }: { label: string; code: string; granted: boolean }) {
  return (
    <li className="flex items-start gap-3 py-2">
      <span
        aria-hidden
        className={cn(
          'rounded-tag mt-0.5 grid size-4 shrink-0 place-items-center border',
          granted ? 'border-accent bg-accent text-accent-ink' : 'border-rule-2',
        )}
      >
        {granted && <Check className="size-3" strokeWidth={3} />}
      </span>
      <div className="min-w-0">
        <p className={cn('text-sm', granted ? 'text-ink' : 'text-muted')}>
          {label}
          <span className="sr-only">{granted ? ' — được cấp' : ' — không được cấp'}</span>
        </p>
        <p className="text-muted text-label">{code}</p>
      </div>
    </li>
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
  );
}
