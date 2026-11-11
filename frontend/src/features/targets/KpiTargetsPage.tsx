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
                  onValueChange={setMonthInput}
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
  const actualValues = new Map(actualSummary?.kpis.map((k) => [k.code, k.value]));
  const compared = configured.filter((code) => actualValues.has(code));
  const reached = compared.filter((code) => actualValues.get(code)! >= Number(values[code])).length;

  return (
    <form onSubmit={(e) => void submit(e)} className="space-y-5" noValidate>
      <div className="spotlight-surface rounded-panel flex flex-wrap items-center justify-between gap-5 px-5 py-5 sm:px-7">
        <div>
          <h2 className="text-section font-bold">
            Tiến độ mục tiêu tháng {month.slice(5, 7)}/{month.slice(0, 4)}
          </h2>
          <div className="text-spotlight-muted text-caption mt-2 flex items-center gap-2">
            <BellRing aria-hidden className="size-4 shrink-0" />
            <span>Nhận cảnh báo khi kết quả chậm so với tiến độ tháng.</span>
          </div>
        </div>
        <dl className="flex flex-wrap gap-x-6 gap-y-3">
          <div className="flex flex-col-reverse gap-1">
            <dt className="text-spotlight-muted text-caption">Mục tiêu đã nhập</dt>
            <dd className="font-display text-3xl font-semibold">
              {configured.length}/{TARGETABLE_KPIS.length}
            </dd>
          </div>
          {actualSummary && (
            <>
              <div className="flex flex-col-reverse gap-1">
                <dt className="text-spotlight-muted text-caption">Đạt mục tiêu</dt>
                <dd className="font-display text-3xl font-semibold">{reached}</dd>
              </div>
              <div className="flex flex-col-reverse gap-1">
                <dt className="text-spotlight-muted text-caption">Chưa đạt mục tiêu</dt>
                <dd className="font-display text-3xl font-semibold">{compared.length - reached}</dd>
              </div>
            </>
          )}
        </dl>
      </div>

      <div className="rounded-panel border-rule bg-paper-2 divide-rule divide-y overflow-hidden border">
        {TARGETABLE_KPIS.map((code) => {
          const meta = KPI_CATALOG[code];
          const Icon = TARGET_ICON[code];
          const raw = values[code].trim();
          const numVal = Number(raw);
          const savedTarget = saved.find((target) => target.kpiCode === code)?.target;
          const isEdited = raw === '' ? savedTarget !== undefined : numVal !== savedTarget;
          const actual = actualValues.get(code);
          const pct = actual != null && numVal > 0 ? Math.round((actual / numVal) * 1000) / 10 : null;
          const isReached = actual != null && actual >= numVal;
          const fieldId = `target-${code}`;
          return (
            <div
              key={code}
              role="group"
              aria-label={`Mục tiêu ${meta.label}`}
              className="bg-paper-2 focus-within:bg-paper-3 hover:not-focus-within:bg-paper-3/45 grid items-start gap-4 px-4 py-5 motion-safe:transition-colors sm:px-5 xl:grid-cols-[minmax(0,1.05fr)_minmax(0,0.8fr)_minmax(0,1.05fr)]"
            >
              <div>
                <div className="mb-2 flex flex-wrap items-start gap-2.5">
                  <div className="flex items-center gap-2.5">
                    <span
                      aria-hidden
                      className="bg-accent-wash border-accent/25 text-accent rounded-control flex size-9 shrink-0 items-center justify-center border"
                    >
                      <Icon className="size-4" />
                    </span>
                    <div>
                      <label htmlFor={fieldId} className="text-ink block cursor-pointer text-base font-bold">
                        {meta.label}
                      </label>
                      <p className="text-muted text-caption">{TARGET_UNIT[code]}</p>
                    </div>
                  </div>
                  <Badge>{savedTarget !== undefined ? 'Đã đặt mục tiêu' : 'Chưa đặt'}</Badge>
                </div>

                <p className="text-muted text-caption leading-relaxed">{meta.description}</p>
              </div>
              <div className="min-w-0 space-y-1.5">
                <div className="text-caption flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
                  <span className="text-ink-2 font-semibold">Định mức tháng</span>
                  {isEdited && (
                    <span id={`${fieldId}-draft`} className="text-accent-strong font-semibold">
                      {raw === '' ? 'Xóa khi lưu' : 'Chưa lưu'}
                    </span>
                  )}
                </div>
                <Input
                  id={fieldId}
                  type="number"
                  min={1}
                  step="any"
                  inputMode="decimal"
                  placeholder="Nhập định mức mục tiêu…"
                  aria-invalid={!!errors[code]}
                  aria-describedby={
                    [
                      errors[code] ? `${fieldId}-error` : numVal > 0 ? `${fieldId}-hint` : null,
                      isEdited ? `${fieldId}-draft` : null,
                    ]
                      .filter(Boolean)
                      .join(' ') || undefined
                  }
                  value={values[code]}
                  onChange={(e) => {
                    setValues((v) => ({ ...v, [code]: e.target.value }));
                    if (errors[code]) setErrors((prev) => ({ ...prev, [code]: undefined }));
                  }}
                />
                {errors[code] ? (
                  <p id={`${fieldId}-error`} role="alert" className="text-danger text-sm">
                    {errors[code]}
                  </p>
                ) : (
                  // Đọc lại số vừa gõ ("= 24 tỷ") vì số tiền VND dài khó đếm chữ số
                  numVal > 0 && (
                    <p id={`${fieldId}-hint`} className="text-accent-strong text-caption font-medium">
                      {`= ${meta.format === 'currency' ? formatShort(numVal) : formatNumber(numVal)}`}
                    </p>
                  )
                )}
              </div>

              {actual != null ? (
                <div className="border-rule bg-paper-3/70 rounded-control min-w-0 space-y-2 border px-3.5 py-3 text-sm">
                  <div className="flex flex-wrap items-end justify-between gap-2">
                    <span className="text-muted text-caption">
                      Thực tế tháng:{' '}
                      <strong className="font-display text-ink mt-1 block text-2xl leading-tight font-semibold [overflow-wrap:anywhere]">
                        {meta.format === 'currency' ? `${formatShort(actual)} ₫` : formatNumber(actual)}
                      </strong>
                    </span>
                    {pct != null && (
                      <Badge tone={isReached ? 'success' : 'warning'}>
                        {isReached ? 'Đạt mục tiêu' : 'Chưa đạt'}
                      </Badge>
                    )}
                  </div>
                  {pct != null && (
                    <>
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
                            isReached ? 'bg-success' : 'bg-warning',
                          )}
                          style={{ width: `${Math.min(100, Math.max(0, pct))}%` }}
                        />
                      </div>
                      <p className="text-ink-2 text-caption">
                        {pct === 100 && !isReached ? 'Gần đạt 100%' : `Đạt ${formatNumber(pct)}%`}
                        {isEdited && <span className="text-muted"> · So với mục tiêu chưa lưu</span>}
                      </p>
                    </>
                  )}
                </div>
              ) : (
                <div className="text-muted text-caption self-center">
                  {actualSummary ? 'Kỳ này chưa có số thực tế cho chỉ số này.' : 'Chưa hiển thị số thực tế'}
                </div>
              )}
            </div>
          );
        })}
      </div>
      <div className="border-rule bg-paper-2 rounded-panel flex flex-wrap items-center justify-between gap-3 border px-4 py-3 sm:px-5">
        <p className="text-muted text-caption">Để trống chỉ số không cần đặt mục tiêu.</p>
        <Button type="submit" loading={saving}>
          Lưu
        </Button>
      </div>
    </form>
  );
}
