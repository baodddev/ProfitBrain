import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { useNavigate } from 'react-router';
import { toast } from 'sonner';
import { z } from 'zod';
import { ApiError, errorMessage } from '@/api/errors';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { Field } from '@/components/ui/Field';
import { Input } from '@/components/ui/Input';
import { applyServerErrors } from '@/lib/formErrors';
import { createDataset, datasetKeys } from './api';

const schema = z.object({
  name: z.string().trim().min(1, 'Tên dataset không được để trống').max(200, 'Tên tối đa 200 ký tự'),
  description: z.string().trim().max(1000, 'Mô tả tối đa 1000 ký tự'),
});
type FormValues = z.infer<typeof schema>;

export function CreateDatasetDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const form = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: { name: '', description: '' },
  });
  const create = useMutation({
    mutationFn: (v: FormValues) => createDataset({ name: v.name, description: v.description || null }),
    onSuccess: async (dataset) => {
      toast.success(`Đã tạo dataset ${dataset.name}`);
      onOpenChange(false);
      form.reset();
      await queryClient.invalidateQueries({ queryKey: datasetKeys.all });
      void navigate(`/datasets/${dataset.id}`);
    },
    onError: (e) => {
      if (e instanceof ApiError && e.status === 409)
        return form.setError('name', { message: errorMessage(e) });
      if (!applyServerErrors(e, form.setError, ['name', 'description'])) toast.error(errorMessage(e));
    },
  });

  const { errors } = form.formState;
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title="Tạo dataset"
      description="Mỗi dataset là một bảng dữ liệu bán hàng; mỗi lần tải file lên thay thế toàn bộ dữ liệu cũ."
    >
      <form onSubmit={form.handleSubmit((v) => create.mutate(v))} className="space-y-4" noValidate>
        <Field label="Tên dataset" htmlFor="dataset-name" error={errors.name?.message} required>
          <Input id="dataset-name" aria-invalid={!!errors.name} {...form.register('name')} />
        </Field>
        <Field label="Mô tả" htmlFor="dataset-description" error={errors.description?.message}>
          <Input id="dataset-description" {...form.register('description')} />
        </Field>
        <div className="flex justify-end gap-2 pt-2">
          <Button variant="secondary" onClick={() => onOpenChange(false)}>
            Hủy
          </Button>
          <Button type="submit" loading={create.isPending}>
            Tạo
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
