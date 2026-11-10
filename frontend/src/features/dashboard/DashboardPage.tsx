import { ArrowUpRight, BarChart3, Database, FileUp, ListChecks, RotateCcw } from 'lucide-react';
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { ApiError } from '@/api/errors';
import { Permissions } from '@/auth/permissions';
import { Button } from '@/components/ui/Button';
import { ErrorBanner } from '@/components/ui/ErrorBanner';
import { DateField } from '@/components/ui/DateField';
import { PageHeader } from '@/components/ui/PageHeader';
import { Select } from '@/components/ui/Select';
import { KpiCardsSkeleton } from '@/components/ui/Skeleton';
import { Can } from '@/features/me/Can';
import { cn } from '@/lib/cn';
import { formatDateOnly } from '@/lib/format';
import { useBreakdown, useDatasetOptions, useKpiSummary, useTimeseries, useTopProducts } from './api';
import { ChannelPieChart, RevenueBarChart, RevenueTrendChart } from './DashboardCharts';
import { KpiCards, RevenueSpotlight } from './KpiCards';
import { CHART_METRICS } from './kpiCatalog';
import type { AnalyticsFilter, ChartMetric, TimeseriesGranularity } from './types';

/** Giới hạn xem theo ngày của backend (`GetTimeseriesQuery.MaxDailyRangeDays`). */
const MAX_DAILY_RANGE_DAYS = 366;

/** Trừ `days` ngày từ một chuỗi DateOnly ("yyyy-MM-dd") theo UTC và không nhỏ hơn `minDate`. */
function shiftDays(dateStr: string, days: number, minDate: string): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d - (days - 1)));
  const shifted = dt.toISOString().slice(0, 10);
  return shifted < minDate ? minDate : shifted;
}

/** Số ngày chênh lệch giữa hai chuỗi DateOnly ("yyyy-MM-dd"). */
function diffDays(from: string, to: string): number {
  const [y1, m1, d1] = from.split('-').map(Number);
  const [y2, m2, d2] = to.split('-').map(Number);
  return Math.round((Date.UTC(y2, m2 - 1, d2) - Date.UTC(y1, m1 - 1, d1)) / 86_400_000);
}

const pillClass = (active: boolean) =>
  cn(
    'rounded-control text-caption focus-visible:outline-focus inline-flex min-h-9 items-center px-2.5 font-semibold whitespace-nowrap focus-visible:outline-2 disabled:cursor-not-allowed disabled:opacity-50',
    active ? 'bg-paper-2 text-accent-strong shadow-lift' : 'text-ink-2 hover:bg-paper-2/70 hover:text-ink',
  );

/** Dashboard cố định (spec D5): bộ lọc lưu trên URL `?dataset=&from=&to=&region=`. */
export function DashboardPage() {
  const [params, setParams] = useSearchParams();
  const [granularity, setGranularity] = useState<TimeseriesGranularity>('month');
  const [metric, setMetric] = useState<ChartMetric>('revenue');
  const [breakdownDim, setBreakdownDim] = useState<'category' | 'customer_segment'>('category');

  const datasets = useDatasetOptions();
  const usable = (datasets.data ?? []).filter((d) => d.currentVersionId && d.minDate && d.maxDate);
  const dataset = usable.find((d) => d.id === params.get('dataset')) ?? usable[0];

  const filter: AnalyticsFilter | null = dataset
    ? {
        datasetId: dataset.id,
        from: params.get('from') ?? dataset.minDate!,
        to: params.get('to') ?? dataset.maxDate!,
        region: params.get('region') || undefined,
      }
    : null;

  const canUseDaily = filter ? diffDays(filter.from, filter.to) <= MAX_DAILY_RANGE_DAYS : false;
  const effectiveGranularity: TimeseriesGranularity = canUseDaily ? granularity : 'month';

  const summary = useKpiSummary(filter);
  const trend = useTimeseries(filter, effectiveGranularity);
  const categories = useBreakdown(filter, breakdownDim);
  const regions = useBreakdown(filter && { ...filter, region: undefined }, 'region');
  const channels = useBreakdown(filter, 'channel');
  const top = useTopProducts(filter);

  const update = (next: Partial<Record<'dataset' | 'from' | 'to' | 'region', string>>) => {
    const merged = {
      dataset: filter?.datasetId ?? '',
      from: filter?.from ?? '',
      to: filter?.to ?? '',
      region: filter?.region ?? '',
      ...next,
    };
    // Đổi dataset thì kỳ và khu vực quay về mặc định của dataset mới.
    if (next.dataset) Object.assign(merged, { from: '', to: '', region: '' });
    setParams(Object.fromEntries(Object.entries(merged).filter(([, v]) => v)), { replace: true });
  };

  const header = (
    <PageHeader
      title="Tổng quan"
      actions={
        dataset && (
          <Can permission={Permissions.AnalysisUse}>
            <Link
              to={`/analysis?dataset=${dataset.id}`}
              className="rounded-control border-accent/25 bg-accent-wash text-accent-strong hover:bg-brand-100 inline-flex min-h-10 items-center gap-2 border px-3.5 text-sm font-semibold"
            >
              Phân tích AI trên bộ dữ liệu này <ArrowUpRight aria-hidden className="size-4" />
            </Link>
          </Can>
        )
      }
      description={
        summary.data
          ? `Kỳ ${formatDateOnly(summary.data.from)} – ${formatDateOnly(summary.data.to)}, so với ${formatDateOnly(summary.data.previousFrom)} – ${formatDateOnly(summary.data.previousTo)}.`
          : 'KPI và biểu đồ doanh thu của dữ liệu hiện hành.'
      }
    />
  );

  if (datasets.isPending)
    return (
      <>
        {header}
        <KpiCardsSkeleton />
      </>
    );

  if (datasets.isError)
    return (
      <>
        {header}
        <ErrorBanner
          message="Không tải được danh sách dữ liệu. Thử tải lại trang."
          onRetry={() => void datasets.refetch()}
        />
      </>
    );

  const notReady = summary.error instanceof ApiError && summary.error.status === 409;
  if (!filter || !dataset || notReady)
    return (
      <>
        {header}
        <section className="spotlight-surface rounded-panel grid items-center gap-8 overflow-hidden p-6 sm:p-9 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)] lg:p-11">
          <div>
            <Database aria-hidden className="text-spotlight-muted mb-5 size-7" />
            <h2 className="font-display max-w-[20ch] text-3xl leading-tight font-semibold tracking-tight sm:text-4xl">
              Chưa có dữ liệu để phân tích
            </h2>
            <p className="text-spotlight-muted mt-3 max-w-md text-sm leading-relaxed">
              Nhập một file bán hàng để xem doanh thu, lợi nhuận và xu hướng theo thời gian.
            </p>
            <Can permission={Permissions.DatasetRead}>
              <Link
                to="/datasets"
                className="text-spotlight bg-spotlight-ink rounded-control hover:bg-spotlight-muted focus-visible:outline-spotlight-ink mt-6 inline-flex min-h-11 items-center gap-2 px-4 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-4"
              >
                Tải dữ liệu lên <ArrowUpRight aria-hidden className="size-4" />
              </Link>
            </Can>
          </div>
          <Can permission={Permissions.DatasetRead}>
            <ol className="border-spotlight-muted/25 divide-spotlight-muted/20 divide-y rounded-xl border bg-white/5 px-4 sm:px-5">
              {[
                {
                  Icon: FileUp,
                  title: 'Chọn file bán hàng',
                  text: 'CSV hoặc Excel chứa ngày giao dịch và doanh thu.',
                },
                {
                  Icon: ListChecks,
                  title: 'Kiểm tra các cột',
                  text: 'Xem trước và xác nhận dữ liệu nào sẽ được nhập.',
                },
                {
                  Icon: BarChart3,
                  title: 'Xem kết quả',
                  text: 'Quay lại Tổng quan sau khi nhập thành công.',
                },
              ].map(({ Icon, title, text }) => (
                <li key={title} className="flex items-center gap-3.5 py-4">
                  <Icon aria-hidden className="text-spotlight-muted size-5 shrink-0" />
                  <div>
                    <p className="text-sm font-semibold">{title}</p>
                    <p className="text-spotlight-muted mt-0.5 text-xs leading-relaxed">{text}</p>
                  </div>
                </li>
              ))}
            </ol>
          </Can>
        </section>
      </>
    );

  const minDate = dataset.minDate!;
  const maxDate = dataset.maxDate!;
  const isFiltered = filter.from !== minDate || filter.to !== maxDate || Boolean(filter.region);
  const presets = [
    { label: '30 ngày cuối', from: shiftDays(maxDate, 30, minDate), to: maxDate },
    { label: '90 ngày cuối', from: shiftDays(maxDate, 90, minDate), to: maxDate },
    { label: 'Toàn kỳ', from: minDate, to: maxDate },
  ];
  const metricLabel = CHART_METRICS[metric].label;

  return (
    <>
      {header}
      <section
        aria-label="Bộ lọc dữ liệu"
        className="rounded-panel border-rule bg-paper-2 mb-5 border px-4 py-3.5 sm:px-5"
      >
        <div className="border-rule mb-3 flex flex-wrap items-center justify-between gap-2 border-b pb-3 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <Database aria-hidden className="text-accent size-3.5" />
            <h2 className="text-ink text-sm font-semibold">Bộ lọc dữ liệu</h2>
            <span className="text-muted">
              · {(dataset.rowCount ?? 0).toLocaleString('vi-VN')} dòng · Phạm vi {formatDateOnly(minDate)} –{' '}
              {formatDateOnly(maxDate)}
            </span>
          </div>
        </div>
        <div className="grid grid-cols-2 items-end gap-3 xl:grid-cols-[minmax(11rem,1.55fr)_minmax(8rem,1fr)_minmax(8rem,1fr)_minmax(8rem,1fr)]">
          <label className="col-span-2 flex min-w-0 flex-col gap-1 text-sm xl:col-span-1">
            <span className="text-muted">Dữ liệu</span>
            <Select value={filter.datasetId} onChange={(e) => update({ dataset: e.target.value })}>
              {usable.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </Select>
          </label>
          <div className="flex flex-col gap-1 text-sm">
            <label className="text-muted" htmlFor="dashboard-date-0">
              Từ ngày
            </label>
            <DateField
              id="dashboard-date-0"
              pickerLabel={'Mở lịch từ ngày'}
              type="date"
              value={filter.from}
              min={minDate}
              max={filter.to}
              onValueChange={(value) => value && update({ from: value })}
            />
          </div>
          <div className="flex flex-col gap-1 text-sm">
            <label className="text-muted" htmlFor="dashboard-date-1">
              Đến ngày
            </label>
            <DateField
              id="dashboard-date-1"
              pickerLabel={'Mở lịch đến ngày'}
              type="date"
              value={filter.to}
              min={filter.from}
              max={maxDate}
              onValueChange={(value) => value && update({ to: value })}
            />
          </div>
          <label className="col-span-2 flex min-w-0 flex-col gap-1 text-sm sm:col-span-1">
            <span className="text-muted">Khu vực</span>
            <Select value={filter.region ?? ''} onChange={(e) => update({ region: e.target.value })}>
              <option value="">Tất cả</option>
              {(regions.data ?? [])
                .filter((r) => r.key)
                .map((r) => (
                  <option key={r.key} value={r.key!}>
                    {r.key}
                  </option>
                ))}
            </Select>
          </label>
          <div
            role="group"
            aria-label="Kỳ nhanh"
            className="col-span-2 flex flex-wrap items-center gap-1.5 sm:col-span-1 sm:justify-end xl:col-span-4"
          >
            {presets.map((p) => {
              const active = filter.from === p.from && filter.to === p.to;
              return (
                <button
                  key={p.label}
                  type="button"
                  aria-pressed={active}
                  onClick={() => update({ from: p.from, to: p.to })}
                  className={cn(
                    'rounded-control text-label h-8 px-2.5 font-medium transition-colors duration-150',
                    active ? 'bg-accent-wash text-accent-strong' : 'bg-paper-3 text-ink-2 hover:text-ink',
                  )}
                >
                  {p.label}
                </button>
              );
            })}
            {isFiltered && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => update({ from: minDate, to: maxDate, region: '' })}
              >
                <RotateCcw aria-hidden className="size-3.5" />
                Đặt lại
              </Button>
            )}
          </div>
        </div>
      </section>

      <section
        aria-label="Kết quả kinh doanh của kỳ"
        className="mb-5 grid min-w-0 items-start gap-4 xl:grid-cols-[minmax(0,0.9fr)_minmax(0,1.6fr)]"
      >
        {summary.isError ? (
          <ErrorBanner
            message="Không tải được KPI. Thử tải lại trang."
            onRetry={() => void summary.refetch()}
          />
        ) : summary.data ? (
          <RevenueSpotlight summary={summary.data} />
        ) : (
          <div
            role="status"
            aria-label="Đang tải doanh thu…"
            className="spotlight-surface rounded-panel min-h-48 animate-pulse motion-reduce:animate-none"
          />
        )}
        <div className="min-w-0">
          <RevenueTrendChart
            rows={trend.data ?? []}
            status={trend.status}
            metric={metric}
            granularity={effectiveGranularity}
            actions={
              <div className="flex min-w-0 flex-wrap items-center gap-2">
                <div
                  role="group"
                  aria-label="Chỉ số biểu đồ"
                  className="bg-paper-3 rounded-control flex flex-wrap items-center gap-0.5 p-1"
                >
                  {(Object.keys(CHART_METRICS) as ChartMetric[]).map((m) => (
                    <button
                      key={m}
                      type="button"
                      aria-pressed={metric === m}
                      onClick={() => setMetric(m)}
                      className={pillClass(metric === m)}
                    >
                      {CHART_METRICS[m].label}
                    </button>
                  ))}
                </div>
                <div
                  role="group"
                  aria-label="Độ chi tiết thời gian"
                  className="bg-paper-3 rounded-control flex items-center gap-0.5 p-1"
                >
                  <button
                    type="button"
                    aria-pressed={effectiveGranularity === 'month'}
                    onClick={() => setGranularity('month')}
                    className={pillClass(effectiveGranularity === 'month')}
                  >
                    Theo tháng
                  </button>
                  <button
                    type="button"
                    aria-pressed={effectiveGranularity === 'day'}
                    disabled={!canUseDaily}
                    title={!canUseDaily ? 'Xem theo ngày tối đa 1 năm (366 ngày)' : undefined}
                    onClick={() => setGranularity('day')}
                    className={pillClass(effectiveGranularity === 'day')}
                  >
                    Theo ngày
                  </button>
                </div>
              </div>
            }
          />
        </div>
      </section>
      {summary.data && (
        <section aria-labelledby="dashboard-kpis" className="mt-6">
          <h2 id="dashboard-kpis" className="text-section text-ink mb-3 font-bold">
            Chỉ số bổ sung
          </h2>
          <KpiCards summary={summary.data} />
        </section>
      )}
      <section aria-labelledby="dashboard-breakdown" className="mt-8">
        <h2 id="dashboard-breakdown" className="text-section text-ink mb-3 font-bold">
          Cơ cấu bán hàng
        </h2>
        <div className="grid gap-4 lg:grid-cols-2">
          <RevenueBarChart
            title={`${metricLabel} theo ${breakdownDim === 'category' ? 'danh mục' : 'phân khúc'}`}
            rows={categories.data ?? []}
            status={categories.status}
            metric={metric}
            actions={
              <div
                role="group"
                aria-label="Chiều phân rã"
                className="bg-paper-3 rounded-control flex flex-wrap items-center gap-0.5 p-1"
              >
                <button
                  type="button"
                  aria-pressed={breakdownDim === 'category'}
                  onClick={() => setBreakdownDim('category')}
                  className={pillClass(breakdownDim === 'category')}
                >
                  Theo danh mục
                </button>
                <button
                  type="button"
                  aria-pressed={breakdownDim === 'customer_segment'}
                  onClick={() => setBreakdownDim('customer_segment')}
                  className={pillClass(breakdownDim === 'customer_segment')}
                >
                  Theo phân khúc
                </button>
              </div>
            }
          />
          <RevenueBarChart
            title={`${metricLabel} theo khu vực`}
            rows={regions.data ?? []}
            status={regions.status}
            metric={metric}
          />
          <ChannelPieChart rows={channels.data ?? []} status={channels.status} metric={metric} />
          <RevenueBarChart
            title="Top 10 sản phẩm"
            rows={top.data ?? []}
            status={top.status}
            metric={metric}
            horizontal
          />
        </div>
      </section>
    </>
  );
}
