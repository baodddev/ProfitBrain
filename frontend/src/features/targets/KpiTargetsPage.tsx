import { BarChart3, Target } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { toast } from 'sonner';
import { errorMessage } from '@/api/errors';
import { Permissions } from '@/auth/permissions';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorBanner } from '@/components/ui/ErrorBanner';
import { Field } from '@/components/ui/Field';
import { Input } from '@/components/ui/Input';
import { PageHeader } from '@/components/ui/PageHeader';
import { Panel } from '@/components/ui/Panel';
import { Select } from '@/components/ui/Select';
import { Spinner } from '@/components/ui/Spinner';
import { useDatasetOptions, useKpiSummary } from '@/features/dashboard/api';
import { KPI_CATALOG } from '@/features/dashboard/kpiCatalog';
import type { KpiSummary } from '@/features/dashboard/types';
import { Can } from '@/features/me/Can';
import { cn } from '@/lib/cn';
import { formatNumber, formatShort } from '@/lib/format';
import { TARGETABLE_KPIS, useKpiTargets, useSaveKpiTargets, type KpiTarget, type TargetableKpi } from './api';

function thisMonth() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

/** Ngày cuối cùng của tháng "yyyy-MM" dưới dạng "yyyy-MM-dd". */
function lastDayOfMonth(monthInput: string): string {
  const [y, m] = monthInput.split('-').map(Number);
  if (!y || !m) return `${monthInput}-28`;
  const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return `${monthInput}-${String(lastDay).padStart(2, '0')}`;
}

/** Mục tiêu tháng cho 4 KPI cộng dồn; job mỗi giờ cảnh báo khi KPI chậm hơn tiến độ. */
export function KpiTargetsPage() {
  const datasets = useDatasetOptions();
  const usable = (datasets.data ?? []).filter((d) => d.currentVersionId);
  const [picked, setPicked] = useState('');
  const [monthInput, setMonthInput] = useState(thisMonth());
  const [compareActuals, setCompareActuals] = useState(false);
  const datasetId = picked || usable[0]?.id || '';
  const month = monthInput ? `${monthInput}-01` : '';
  const targets = useKpiTargets(datasetId, month);
  const actualSummary = useKpiSummary(
    compareActuals && datasetId && monthInput
      ? { datasetId, from: `${monthInput}-01`, to: lastDayOfMonth(monthInput) }
      : null,
  );

  return (
    <>
      <PageHeader
        title="Mục tiêu KPI"
        description="Đặt mục tiêu tháng; mỗi giờ hệ thống so với tiến độ và gửi thông báo khi KPI đang chậm. Để trống một ô để bỏ mục tiêu đó."
        actions={
          usable.length > 0 ? (
            <Button
              variant="secondary"
              size="sm"
              aria-pressed={compareActuals}
              onClick={() => setCompareActuals((v) => !v)}
            >
              <BarChart3 aria-hidden className="size-4" />
              {compareActuals ? 'Ẩn số thực tế' : 'Đối chiếu thực tế tháng'}
            </Button>
          ) : undefined
        }
      />
      {datasets.isError ? (
        <ErrorBanner message={errorMessage(datasets.error)} onRetry={() => void datasets.refetch()} />
      ) : !datasets.isPending && usable.length === 0 ? (
        <EmptyState
          icon={Target}
          title="Chưa có dữ liệu sẵn sàng"
          description="Tải một file dữ liệu bán hàng lên và chờ nhập xong trước khi đặt mục tiêu KPI."
          action={
            <Can permission={Permissions.DatasetRead}>
              <Link
                to="/datasets"
                className="bg-accent text-accent-ink hover:bg-accent-strong rounded-control inline-flex h-10 items-center px-4 text-sm font-medium transition-colors duration-150"
              >
                Tải dữ liệu lên
              </Link>
            </Can>
          }
        />
      ) : (
        <Panel>
          <div className="space-y-5">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Dữ liệu" htmlFor="target-dataset">
                <Select
                  id="target-dataset"
                  value={datasetId}
                  onChange={(e) => setPicked(e.target.value)}
                  disabled={!usable.length}
                >
                  {usable.length === 0 && <option value="">Chưa có dữ liệu sẵn sàng</option>}
                  {usable.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Tháng" htmlFor="target-month">
                <Input
                  id="target-month"
                  type="month"
                  value={monthInput}
                  onChange={(e) => setMonthInput(e.target.value)}
                  required
                />
              </Field>
            </div>
            {targets.isError ? (
              <ErrorBanner message={errorMessage(targets.error)} onRetry={() => void targets.refetch()} />
            ) : targets.data ? (
              // key: đổi dataset/tháng hoặc tải lại sau khi lưu thì nạp lại ô nhập từ server.
              <TargetForm
                key={`${datasetId}:${month}:${targets.dataUpdatedAt}`}
                datasetId={datasetId}
                month={month}
                saved={targets.data}
                actualSummary={compareActuals ? actualSummary.data : undefined}
              />
            ) : (
              datasetId && month && <Spinner />
            )}
          </div>
        </Panel>
      )}
    </>
  );
}

function TargetForm({
  datasetId,
  month,
  saved,
  actualSummary,
}: {
  datasetId: string;
  month: string;
  saved: KpiTarget[];
  actualSummary?: KpiSummary;
}) {
  const save = useSaveKpiTargets();
  const [values, setValues] = useState(() => {
    const initial: Record<TargetableKpi, string> = { revenue: '', gross_profit: '', orders: '', units: '' };
    for (const t of saved) initial[t.kpiCode] = String(t.target);
    return initial;
  });
  const [errors, setErrors] = useState<Partial<Record<TargetableKpi, string>>>({});
  const [saving, setSaving] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const nextErrors: Partial<Record<TargetableKpi, string>> = {};
    for (const code of TARGETABLE_KPIS) {
      const raw = values[code].trim();
      if (raw !== '' && (!Number.isFinite(Number(raw)) || Number(raw) <= 0)) {
        nextErrors[code] = 'Mục tiêu phải lớn hơn 0.';
      }
    }
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    setSaving(true);
    try {
      await save(datasetId, month, saved, values);
      toast.success('Đã lưu mục tiêu');
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={(e) => void submit(e)} className="space-y-5" noValidate>
      <div className="grid gap-4 sm:grid-cols-2">
        {TARGETABLE_KPIS.map((code) => {
          const meta = KPI_CATALOG[code];
          const numVal = Number(values[code]);
          const actual = actualSummary?.kpis.find((k) => k.code === code)?.value;
          const pct = actual != null && numVal > 0 ? Math.round((actual / numVal) * 1000) / 10 : null;
          return (
            <div key={code} className="space-y-2">
              <Field
                label={meta.label}
                htmlFor={`target-${code}`}
                error={errors[code]}
                // Đọc lại số vừa gõ ("= 24 tỷ") vì số tiền VND dài khó đếm chữ số
                hint={numVal > 0 ? `= ${formatShort(numVal)}` : undefined}
              >
                <Input
                  id={`target-${code}`}
                  type="number"
                  min={1}
                  step="any"
                  inputMode="decimal"
                  value={values[code]}
                  onChange={(e) => {
                    setValues((v) => ({ ...v, [code]: e.target.value }));
                    if (errors[code]) setErrors((prev) => ({ ...prev, [code]: undefined }));
                  }}
                />
              </Field>
              {actual != null && (
                <div className="bg-paper-3 rounded-control space-y-1.5 px-3 py-2 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-muted">
                      Thực tế tháng:{' '}
                      <strong className="text-ink font-medium">
                        {meta.format === 'currency' ? `${formatShort(actual)} ₫` : formatNumber(actual)}
                      </strong>
                    </span>
                    {pct != null && (
                      <span
                        className={cn('font-semibold', pct >= 100 ? 'text-success' : 'text-accent-strong')}
                      >
                        Đạt {formatNumber(pct)}%
                      </span>
                    )}
                  </div>
                  {pct != null && (
                    <div
                      role="progressbar"
                      aria-label={`Tiến độ ${meta.label}`}
                      aria-valuenow={Math.min(100, Math.round(pct))}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      className="bg-paper-2 h-1.5 overflow-hidden rounded-full"
                    >
                      <div
                        className={cn(
                          'h-full transition-[width] duration-150',
                          pct >= 100 ? 'bg-success' : 'bg-accent',
                        )}
                        style={{ width: `${Math.min(100, Math.max(0, pct))}%` }}
                      />
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
      <Button type="submit" loading={saving}>
        Lưu
      </Button>
    </form>
  );
}
