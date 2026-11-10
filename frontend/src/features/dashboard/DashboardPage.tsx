import { Database, RotateCcw } from 'lucide-react';
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { ApiError } from '@/api/errors';
import { Permissions } from '@/auth/permissions';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorBanner } from '@/components/ui/ErrorBanner';
import { Input } from '@/components/ui/Input';
import { PageHeader } from '@/components/ui/PageHeader';
import { Select } from '@/components/ui/Select';
import { KpiCardsSkeleton } from '@/components/ui/Skeleton';
import { Can } from '@/features/me/Can';
import { cn } from '@/lib/cn';
import { formatDateOnly } from '@/lib/format';
import { useBreakdown, useDatasetOptions, useKpiSummary, useTimeseries, useTopProducts } from './api';
import { ChannelPieChart, RevenueBarChart, RevenueTrendChart } from './DashboardCharts';
import { KpiCards } from './KpiCards';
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
    'rounded-control text-label inline-flex h-7 shrink-0 items-center px-2.5 font-medium whitespace-nowrap transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-50',
    active ? 'bg-accent-wash text-accent-strong' : 'bg-paper-3 text-ink-2 hover:text-ink',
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
        <EmptyState
          icon={Database}
          title="Chưa có dữ liệu để phân tích"
          description="Tải một file dữ liệu bán hàng lên và chờ nhập xong để xem KPI."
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
        className="rounded-panel border-rule/80 bg-paper-2 shadow-lift mb-6 border px-5 py-4"
      >
        <div className="border-rule/60 mb-3.5 flex flex-wrap items-center justify-between gap-2 border-b pb-3 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <span className="bg-accent-wash text-accent-strong rounded-tag px-2 py-0.5 font-semibold">
              Nguồn dữ liệu đang chọn
            </span>
            <span className="text-ink font-medium">{dataset.name}</span>
            <span className="text-muted">
              · {(dataset.rowCount ?? 0).toLocaleString('vi-VN')} dòng · Phạm vi {formatDateOnly(minDate)} –{' '}
              {formatDateOnly(maxDate)}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <Link
              to={`/analysis?dataset=${dataset.id}`}
              className="text-accent hover:text-accent-strong font-medium underline-offset-4 hover:underline"
            >
              Phân tích AI trên bộ dữ liệu này →
            </Link>
          </div>
        </div>
        <div className="flex flex-wrap items-end gap-3">
          <label className="flex min-w-44 flex-col gap-1 text-sm">
            <span className="text-muted">Dữ liệu</span>
            <Select value={filter.datasetId} onChange={(e) => update({ dataset: e.target.value })}>
              {usable.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </Select>
          </label>
          <label className="flex flex-col gap-1 text-sm">
            <span className="text-muted">Từ ngày</span>
            <Input
              type="date"
              value={filter.from}
              min={minDate}
              max={filter.to}
              onChange={(e) => e.target.value && update({ from: e.target.value })}
            />
          </label>
          <label className="flex flex-col gap-1 text-sm">
            <span className="text-muted">Đến ngày</span>
            <Input
              type="date"
              value={filter.to}
              min={filter.from}
              max={maxDate}
              onChange={(e) => e.target.value && update({ to: e.target.value })}
            />
          </label>
          <label className="flex min-w-36 flex-col gap-1 text-sm">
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
          <div className="ml-auto flex flex-wrap items-center gap-1.5">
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

      {summary.isError ? (
        <ErrorBanner
          message="Không tải được KPI. Thử tải lại trang."
          onRetry={() => void summary.refetch()}
        />
      ) : summary.data ? (
        <KpiCards summary={summary.data} />
      ) : (
        <KpiCardsSkeleton />
      )}

      <div className="mt-6 grid gap-4 lg:grid-cols-2">
        <div className="lg:col-span-2">
          <RevenueTrendChart
            rows={trend.data ?? []}
            status={trend.status}
            metric={metric}
            granularity={effectiveGranularity}
            actions={
              <div className="flex flex-wrap items-center gap-3">
                <div role="group" aria-label="Chỉ số biểu đồ" className="flex items-center gap-1">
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
                <div role="group" aria-label="Độ chi tiết thời gian" className="flex items-center gap-1">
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
        <RevenueBarChart
          title={`${metricLabel} theo ${breakdownDim === 'category' ? 'danh mục' : 'phân khúc'}`}
          rows={categories.data ?? []}
          status={categories.status}
          metric={metric}
          actions={
            <div role="group" aria-label="Chiều phân rã" className="flex items-center gap-1">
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
    </>
  );
}
