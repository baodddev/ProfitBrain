import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { toast } from 'sonner';
import { ApiError, errorMessage } from '@/api/errors';
import { Permissions } from '@/auth/permissions';
import { Button } from '@/components/ui/Button';
import { Checkbox } from '@/components/ui/Checkbox';
import { ErrorBanner } from '@/components/ui/ErrorBanner';
import { Field } from '@/components/ui/Field';
import { Input } from '@/components/ui/Input';
import { Panel } from '@/components/ui/Panel';
import { Select } from '@/components/ui/Select';
import { Spinner } from '@/components/ui/Spinner';
import { Table, TBody, Td, Th, THead, Tr } from '@/components/ui/Table';
import { useHasPermission, useMe } from '@/features/me/api';
import { confirmMapping, datasetKeys, useDatasetFields } from './api';
import {
  CULTURES,
  initialMappingValues,
  sampleValues,
  toDatasetSchema,
  unmappedHeaders,
  validateMapping,
  type MappingValues,
} from './mapping';
import type { DatasetField, DatasetVersion, DetectedColumns } from './types';

/** Nhánh `AwaitingMapping` của trang lần nhập: ghép cột trong file với trường chuẩn rồi xác nhận để nhập. */
export function MappingForm({ datasetId, version }: { datasetId: string; version: DatasetVersion }) {
  const fields = useDatasetFields();
  const me = useMe();
  const canWrite = useHasPermission(Permissions.DatasetWrite);

  if (fields.isPending || me.isPending) return <Spinner />;
  if (fields.isError)
    return <ErrorBanner message={errorMessage(fields.error)} onRetry={() => void fields.refetch()} />;
  if (!canWrite)
    return (
      <p className="bg-warning-wash text-warning rounded-panel px-5 py-4">
        File đang chờ người có quyền ghi dữ liệu xác nhận ghép cột.
      </p>
    );
  if (!version.detectedColumns)
    return (
      <p role="alert" className="text-danger text-sm">
        Thiếu thông tin cột của file.
      </p>
    );
  return (
    <MappingEditor
      datasetId={datasetId}
      versionId={version.id}
      detected={version.detectedColumns}
      fields={fields.data}
    />
  );
}

interface EditorProps {
  datasetId: string;
  versionId: string;
  detected: DetectedColumns;
  fields: DatasetField[];
}

function MappingEditor({ datasetId, versionId, detected, fields }: EditorProps) {
  const queryClient = useQueryClient();
  const [values, setValues] = useState<MappingValues>(() => initialMappingValues(detected, fields));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);

  const confirm = useMutation({
    mutationFn: () => confirmMapping(datasetId, versionId, toDatasetSchema(values)),
    onSuccess: async () => {
      toast.success('Đã xác nhận ghép cột, đang nhập dữ liệu…');
      // Version chuyển sang Importing → useDatasetVersion tự poll lại.
      await queryClient.invalidateQueries({ queryKey: datasetKeys.version(datasetId, versionId) });
    },
    onError: async (e) => {
      if (e instanceof ApiError && e.status === 400) {
        const next: Record<string, string> = {};
        const general: string[] = [];
        for (const [key, messages] of Object.entries(e.fieldErrors)) {
          if (key.startsWith('columns.') || key === 'dateFormat') next[key] = messages[0];
          else general.push(...messages);
        }
        setErrors(next);
        setFormError(general.join(' ') || null);
        return;
      }
      toast.error(errorMessage(e));
      // 409: version đã được xác nhận ở tab khác → tải lại trạng thái thật.
      if (e instanceof ApiError && e.status === 409)
        await queryClient.invalidateQueries({ queryKey: datasetKeys.version(datasetId, versionId) });
    },
  });

  const setColumn = (key: string, column: string) =>
    setValues((v) => ({
      ...v,
      columns: { ...v.columns, [key]: column },
      extraColumns: v.extraColumns.filter((c) => c !== column),
    }));
  const toggleExtra = (header: string) =>
    setValues((v) => ({
      ...v,
      extraColumns: v.extraColumns.includes(header)
        ? v.extraColumns.filter((c) => c !== header)
        : [...v.extraColumns, header],
    }));

  const submit = () => {
    const found = validateMapping(values, fields);
    setErrors(found);
    setFormError(null);
    if (Object.keys(found).length === 0) confirm.mutate();
  };

  const extras = unmappedHeaders(detected.headers, values);
  const cultures = CULTURES.some((c) => c.value === values.culture)
    ? CULTURES
    : [...CULTURES, { value: values.culture, label: values.culture }];

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
      className="space-y-6"
      noValidate
    >
      <Panel
        title="Ghép cột trong file với trường chuẩn"
        description="Mapping được lưu lại; lần sau tải file cùng tiêu đề sẽ nhập tự động."
      >
        <div className="space-y-3">
          {fields.map((f) => {
            const column = values.columns[f.key] ?? '';
            const samples = column ? sampleValues(detected, column) : [];
            const error = errors[`columns.${f.key}`];
            return (
              <div
                key={f.key}
                data-testid={`field-${f.key}`}
                className="rounded-control border-rule/70 bg-paper/50 grid gap-3 border p-3.5 sm:grid-cols-2 sm:items-start sm:gap-6"
              >
                <Field label={f.label} htmlFor={`map-${f.key}`} required={f.required} error={error}>
                  <Select
                    id={`map-${f.key}`}
                    value={column}
                    onChange={(e) => setColumn(f.key, e.target.value)}
                    aria-invalid={!!error}
                  >
                    <option value="">Không dùng</option>
                    {detected.headers.map((h) => (
                      <option key={h} value={h}>
                        {h}
                      </option>
                    ))}
                  </Select>
                </Field>
                {samples.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5 sm:pt-7">
                    <span className="text-muted text-label">Ví dụ</span>
                    {samples.map((s, i) => (
                      <span
                        key={i}
                        className="border-rule bg-paper-3 text-ink-2 rounded-tag text-label border px-2 py-0.5"
                      >
                        {s}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </Panel>

      <Panel title="Định dạng">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Kiểu số và ngày" htmlFor="map-culture">
            <Select
              id="map-culture"
              value={values.culture}
              onChange={(e) => setValues((v) => ({ ...v, culture: e.target.value }))}
            >
              {cultures.map((c) => (
                <option key={c.value} value={c.value}>
                  {c.label}
                </option>
              ))}
            </Select>
          </Field>
          <Field
            label="Định dạng ngày"
            htmlFor="map-date-format"
            error={errors.dateFormat}
            hint="Để trống để tự nhận. Ví dụ: dd/MM/yyyy"
          >
            <Input
              id="map-date-format"
              value={values.dateFormat}
              placeholder="Tự nhận"
              maxLength={50}
              aria-invalid={!!errors.dateFormat}
              onChange={(e) => setValues((v) => ({ ...v, dateFormat: e.target.value }))}
            />
          </Field>
        </div>
      </Panel>

      {extras.length > 0 && (
        <Panel title="Cột bổ sung" description="Cột được chọn sẽ lưu nguyên văn để AI và báo cáo dùng thêm.">
          <div className="grid gap-3 sm:grid-cols-3">
            {extras.map((h) => (
              <Checkbox
                key={h}
                label={h}
                checked={values.extraColumns.includes(h)}
                onChange={() => toggleExtra(h)}
              />
            ))}
          </div>
        </Panel>
      )}

      <section className="space-y-3">
        <h2 className="font-display text-ink text-lg font-semibold tracking-tight">Dữ liệu mẫu trong file</h2>
        <Table>
          <THead>
            <Tr>
              {detected.headers.map((h) => (
                <Th key={h}>{h}</Th>
              ))}
            </Tr>
          </THead>
          <TBody>
            {detected.sampleRows.slice(0, 5).map((row, i) => (
              <Tr key={i}>
                {detected.headers.map((h, j) => (
                  <Td key={h} className="whitespace-nowrap">
                    {row[j] ?? ''}
                  </Td>
                ))}
              </Tr>
            ))}
          </TBody>
        </Table>
      </section>

      {formError && (
        <p role="alert" className="bg-danger-wash text-danger rounded-panel px-5 py-4">
          {formError}
        </p>
      )}
      <Button type="submit" loading={confirm.isPending}>
        Xác nhận và nhập dữ liệu
      </Button>
    </form>
  );
}
