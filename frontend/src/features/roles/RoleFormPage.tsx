import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft } from 'lucide-react';
import { Controller, useForm } from 'react-hook-form';
import { Link, useNavigate, useParams } from 'react-router';
import { toast } from 'sonner';
import { z } from 'zod';
import { ApiError, errorMessage } from '@/api/errors';
import { Button } from '@/components/ui/Button';
import { Checkbox } from '@/components/ui/Checkbox';
import { ErrorBanner } from '@/components/ui/ErrorBanner';
import { Field } from '@/components/ui/Field';
import { Input } from '@/components/ui/Input';
import { PageHeader } from '@/components/ui/PageHeader';
import { Panel } from '@/components/ui/Panel';
import { Spinner } from '@/components/ui/Spinner';
import { applyServerErrors } from '@/lib/formErrors';
import { createRole, getRole, listPermissions, roleKeys, updateRole } from './api';
import { groupPermissions } from './permissionGroups';
import type { PermissionItem, Role } from './types';

const schema = z.object({
  name: z.string().trim().min(2, 'Tên vai trò dài 2–100 ký tự').max(100, 'Tên vai trò dài 2–100 ký tự'),
  description: z.string().trim().max(300, 'Mô tả tối đa 300 ký tự'),
  permissions: z.array(z.string()),
});
type FormValues = z.infer<typeof schema>;

/** `/admin/roles/new` và `/admin/roles/:id` — tạo/sửa vai trò; vai trò hệ thống chỉ xem. */
export function RoleFormPage() {
  const { id } = useParams();
  const permissions = useQuery({
    queryKey: roleKeys.permissions,
    queryFn: ({ signal }) => listPermissions(signal),
    staleTime: Infinity,
  });
  const role = useQuery({
    queryKey: roleKeys.detail(id ?? 'new'),
    queryFn: ({ signal }) => getRole(id!, signal),
    enabled: !!id,
  });

  if (permissions.isPending || (id && role.isPending)) return <Spinner />;
  if (permissions.isError || role.isError)
    return (
      <ErrorBanner
        message={errorMessage(permissions.error ?? role.error)}
        onRetry={() => {
          if (permissions.isError) void permissions.refetch();
          if (role.isError) void role.refetch();
        }}
      />
    );
  return <RoleForm role={id ? role.data : undefined} permissions={permissions.data} />;
}

function RoleForm({ role, permissions }: { role?: Role; permissions: PermissionItem[] }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const readOnly = role?.isSystem ?? false;
  const form = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: {
      name: role?.name ?? '',
      description: role?.description ?? '',
      permissions: role?.permissions ?? [],
    },
  });

  const save = useMutation({
    mutationFn: (v: FormValues) => {
      const body = { name: v.name, description: v.description || null, permissions: v.permissions };
      return role ? updateRole(role.id, body) : createRole(body);
    },
    onSuccess: async (saved) => {
      toast.success(role ? `Đã lưu vai trò ${saved.name}` : `Đã tạo vai trò ${saved.name}`);
      await queryClient.invalidateQueries({ queryKey: roleKeys.all });
      void navigate('/admin/roles');
    },
    onError: (e) => {
      if (e instanceof ApiError && e.status === 409)
        return form.setError('name', { message: errorMessage(e) });
      if (!applyServerErrors(e, form.setError, ['name', 'description', 'permissions']))
        toast.error(errorMessage(e));
    },
  });

  const { errors } = form.formState;
  const groups = groupPermissions(permissions);

  return (
    <>
      <PageHeader
        title={role ? role.name : 'Tạo vai trò'}
        actions={
          <Link
            to="/admin/roles"
            className="text-accent hover:text-accent-strong inline-flex items-center gap-1.5 self-center text-sm font-medium underline-offset-4 hover:underline"
          >
            <ArrowLeft aria-hidden className="size-4" />
            Danh sách vai trò
          </Link>
        }
      />
      {readOnly && (
        <p className="bg-warning-wash text-warning rounded-panel mb-6 px-5 py-4">
          Vai trò hệ thống không sửa được.
        </p>
      )}
      <form onSubmit={form.handleSubmit((v) => save.mutate(v))} className="space-y-6" noValidate>
        <fieldset disabled={readOnly} className="space-y-6">
          <Panel title="Thông tin vai trò">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Tên vai trò" htmlFor="role-name" error={errors.name?.message} required>
                <Input id="role-name" aria-invalid={!!errors.name} {...form.register('name')} />
              </Field>
              <Field label="Mô tả" htmlFor="role-description" error={errors.description?.message}>
                <Input id="role-description" {...form.register('description')} />
              </Field>
            </div>
          </Panel>
          <Controller
            control={form.control}
            name="permissions"
            render={({ field }) => (
              <Panel title="Quyền" description={`Đã chọn ${field.value.length}/${permissions.length} quyền.`}>
                <div className="grid gap-4 sm:grid-cols-2">
                  {groups.map((group) => {
                    const groupCodes = group.items.map((p) => p.code);
                    const allInGroup = groupCodes.every((c) => field.value.includes(c));
                    return (
                      <fieldset
                        key={group.key}
                        className="rounded-panel border-rule/80 bg-paper/55 space-y-3 border p-4 sm:p-5"
                      >
                        <legend className="text-ink px-2 text-sm font-semibold">{group.label}</legend>
                        {!readOnly && (
                          <div className="border-rule mb-3 flex justify-end border-b pb-2.5">
                            <button
                              type="button"
                              aria-label={`${allInGroup ? 'Bỏ chọn nhóm' : 'Chọn nhóm'} ${group.label}`}
                              onClick={() =>
                                field.onChange(
                                  allInGroup
                                    ? field.value.filter((c) => !groupCodes.includes(c))
                                    : [...new Set([...field.value, ...groupCodes])],
                                )
                              }
                              className="text-accent hover:text-accent-strong text-label font-medium hover:underline"
                            >
                              {allInGroup ? 'Bỏ chọn nhóm' : 'Chọn nhóm'}
                            </button>
                          </div>
                        )}
                        {group.items.map((p) => (
                          <Checkbox
                            key={p.code}
                            label={
                              <>
                                {p.description} <span className="text-muted text-label">({p.code})</span>
                              </>
                            }
                            checked={field.value.includes(p.code)}
                            onChange={(e) =>
                              field.onChange(
                                e.target.checked
                                  ? [...field.value, p.code]
                                  : field.value.filter((c) => c !== p.code),
                              )
                            }
                          />
                        ))}
                      </fieldset>
                    );
                  })}
                </div>
              </Panel>
            )}
          />
        </fieldset>
        {!readOnly && (
          <Button type="submit" loading={save.isPending}>
            {role ? 'Lưu thay đổi' : 'Tạo vai trò'}
          </Button>
        )}
      </form>
    </>
  );
}
