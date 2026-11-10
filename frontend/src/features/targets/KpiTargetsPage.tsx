import {
  BarChart3,
  BellRing,
  Package,
  ShoppingBag,
  Target,
  TrendingUp,
  Wallet,
  type LucideIcon,
} from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { toast } from 'sonner';
import { errorMessage } from '@/api/errors';
import { Permissions } from '@/auth/permissions';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorBanner } from '@/components/ui/ErrorBanner';
import { Field } from '@/components/ui/Field';
import { DateField } from '@/components/ui/DateField';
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

const TARGET_ICON: Record<TargetableKpi, LucideIcon> = {
  revenue: TrendingUp,
  gross_profit: Wallet,
  orders: ShoppingBag,
  units: Package,
};

const TARGET_UNIT: Record<TargetableKpi, string> = {
  revenue: 'VND / tháng',
  gross_profit: 'VND / tháng',
  orders: 'Đơn hàng / tháng',
  units: 'Sản phẩm / tháng',
};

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
        description="Đặt mục tiêu theo tháng và theo dõi kết quả thực tế của từng bộ dữ liệu."
      />
      {datasets.isError ? (
        <ErrorBanner message={errorMessage(datasets.error)} onRetry={() => void datasets.refetch()} />
      ) : !datasets.isPending && usable.length === 0 ? (
        <EmptyState
          icon={Target}
          title="Chưa có dữ liệu sẵn sàng"
          description="Nhập dữ liệu bán hàng trước khi đặt mục tiêu KPI."
          action={
            <Can permission={Permissions.DatasetRead}>
              <Link to="/datasets" className="text-accent font-semibold hover:underline">
                Tải dữ liệu lên
              </Link>
            </Can>
          }
        />
      ) : (
        <div className="space-y-5">
          <Panel
            title="Kỳ theo dõi"
            description="Đối chiếu mục tiêu và số thực tế của cùng một tháng."
            actions={
              usable.length > 0 ? (
                <Button
                  variant={compareActuals ? 'secondary' : 'primary'}
                  aria-pressed={compareActuals}
                  onClick={() => setCompareActuals((v) => !v)}
                >
                  <BarChart3 aria-hidden className="size-4" />
                  {compareActuals ? 'Ẩn số thực tế' : 'Đối chiếu thực tế tháng'}
                </Button>
              ) : undefined
            }
          >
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
                <DateField
                  pickerLabel="Chọn tháng theo dõi"
                  id="target-month"
                  type="month"
                  value={monthInput}
                  onChange={(e) => setMonthInput(e.target.value)}
                  required
                />
              </Field>
            </div>
          </Panel>
          {compareActuals && actualSummary.isError && (
            <ErrorBanner
              message={errorMessage(actualSummary.error)}
              onRetry={() => void actualSummary.refetch()}
            />
          )}
          {compareActuals && actualSummary.isFetching && (
            <p role="status" className="text-muted text-sm">
              Đang tải số thực tế tháng…
            </p>
          )}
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

  const configured = TARGETABLE_KPIS.filter((code) => Number(values[code]) > 0);
  const reached = configured.filter(
    (code) => (actualSummary?.kpis.find((k) => k.code === code)?.value ?? -Infinity) >= Number(values[code]),
  );

  return (
    <form onSubmit={(e) => void submit(e)} className="space-y-5" noValidate>
      <div className="spotlight-surface rounded-panel flex flex-wrap items-center justify-between gap-5 px-5 py-5 sm:px-7">
        <div>
          <h2 className="font-display text-xl font-semibold">Tiến độ mục tiêu</h2>
          <div className="text-spotlight-muted mt-2 flex items-center gap-2 text-xs">
            <BellRing aria-hidden className="size-4 shrink-0" />
            <span>Nhận cảnh báo khi kết quả chậm so với tiến độ tháng.</span>
          </div>
        </div>
        <div className="flex flex-wrap gap-5 text-sm">
          <span>
            <strong className="font-display mr-1 text-2xl">
              {configured.length}/{TARGETABLE_KPIS.length}
            </strong>{' '}
            mục tiêu đã nhập
          </span>
          {actualSummary && (
            <span>
              <strong className="font-display mr-1 text-2xl">
                {reached.length}/{configured.length}
              </strong>{' '}
              đạt mục tiêu
            </span>
          )}
        </div>
      </div>

      <div className="rounded-panel border-rule bg-paper-2 divide-rule divide-y overflow-hidden border">
        {TARGETABLE_KPIS.map((code) => {
          const meta = KPI_CATALOG[code];
          const Icon = TARGET_ICON[code];
          const numVal = Number(values[code]);
          const actual = actualSummary?.kpis.find((k) => k.code === code)?.value;
          const pct = actual != null && numVal > 0 ? Math.round((actual / numVal) * 1000) / 10 : null;
          return (
            <div
              key={code}
              className={cn(
                'grid items-center gap-4 px-4 py-4 sm:px-5 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]',
                code === 'revenue' && 'bg-accent-wash/55',
              )}
            >
              <div>
                <div className="mb-3 flex items-start justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <span
                      aria-hidden
                      className="bg-accent-wash border-accent/25 text-accent rounded-control flex size-9 shrink-0 items-center justify-center border"
                    >
                      <Icon className="size-4" />
                    </span>
                    <div>
                      <label
                        htmlFor={`target-${code}`}
                        className="text-ink block cursor-pointer text-sm font-semibold"
                      >
                        {meta.label}
                      </label>
                      <p className="text-muted text-xs">{TARGET_UNIT[code]}</p>
                    </div>
                  </div>
                  <Badge tone={pct != null ? (pct >= 100 ? 'success' : 'warning') : 'neutral'}>
                    {pct != null
                      ? pct >= 100
                        ? 'Đạt mục tiêu'
                        : 'Chưa đạt'
                      : numVal > 0
                        ? 'Đã nhập mục tiêu'
                        : 'Chưa đặt'}
                  </Badge>
                </div>

                <p className="text-muted mb-3 text-xs leading-relaxed">{meta.description}</p>

                <div className="space-y-1.5">
                  <Input
                    id={`target-${code}`}
                    type="number"
                    min={1}
                    step="any"
                    inputMode="decimal"
                    placeholder="Nhập định mức mục tiêu…"
                    aria-invalid={!!errors[code]}
                    aria-describedby={
                      errors[code] ? `target-${code}-error` : numVal > 0 ? `target-${code}-hint` : undefined
                    }
                    value={values[code]}
                    onChange={(e) => {
                      setValues((v) => ({ ...v, [code]: e.target.value }));
                      if (errors[code]) setErrors((prev) => ({ ...prev, [code]: undefined }));
                    }}
                  />
                  {errors[code] ? (
                    <p id={`target-${code}-error`} role="alert" className="text-danger text-sm">
                      {errors[code]}
                    </p>
                  ) : (
                    // Đọc lại số vừa gõ ("= 24 tỷ") vì số tiền VND dài khó đếm chữ số
                    numVal > 0 && (
                      <p id={`target-${code}-hint`} className="text-accent text-xs font-medium">
                        {`= ${formatShort(numVal)}`}
                      </p>
                    )
                  )}
                </div>
              </div>

              {actual != null ? (
                <div className="border-rule bg-paper-3/70 rounded-control min-w-0 space-y-2 border px-3.5 py-3 text-sm">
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
                      aria-valuenow={Math.min(100, Math.max(0, Math.round(pct)))}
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
              ) : (
                <div className="border-rule/60 text-muted mt-4 flex items-center justify-between border-t pt-2.5 text-xs">
                  <span>Chu kỳ đối chiếu: Hàng giờ</span>
                  <span>
                    {numVal > 0
                      ? `Định mức: ${meta.format === 'currency' ? `${formatShort(numVal)} ₫` : formatNumber(numVal)}`
                      : 'Để trống nếu không áp dụng'}
                  </span>
                </div>
              )}
            </div>
          );
        })}
      </div>
      <div className="border-rule/70 flex items-center justify-end border-t pt-4">
        <Button type="submit" loading={saving}>
          Lưu
        </Button>
      </div>
    </form>
  );
}
