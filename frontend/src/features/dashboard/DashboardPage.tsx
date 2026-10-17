import { Database } from 'lucide-react';
import { Link, useSearchParams } from 'react-router';
import { EmptyState } from '@/components/ui/EmptyState';
import { Input } from '@/components/ui/Input';
import { PageHeader } from '@/components/ui/PageHeader';
import { Select } from '@/components/ui/Select';
import { Spinner } from '@/components/ui/Spinner';
import { ApiError } from '@/api/errors';
import { Permissions } from '@/auth/permissions';
import { Can } from '@/features/me/Can';
import { formatDateOnly } from '@/lib/format';
import { useBreakdown, useDatasetOptions, useKpiSummary, useTimeseries, useTopProducts } from './api';
import { ChannelPieChart, RevenueBarChart, RevenueTrendChart } from './DashboardCharts';
import { KpiCards } from './KpiCards';
import type { AnalyticsFilter } from './types';

/** Dashboard cố định (spec D5): bộ lọc lưu trên URL `?dataset=&from=&to=&region=`. */
export function DashboardPage() {
  const [params, setParams] = useSearchParams();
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

  const summary = useKpiSummary(filter);
  const trend = useTimeseries(filter);
  const categories = useBreakdown(filter, 'category');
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
        <Spinner />
      </>
    );

  if (datasets.isError)
    return (
      <>
        {header}
        <p role="alert" className="text-danger text-sm">
          Không tải được danh sách dữ liệu. Thử tải lại trang.
        </p>
      </>
    );

  const notReady = summary.error instanceof ApiError && summary.error.status === 409;
  if (!filter || notReady)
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

  return (
    <>
      {header}
      <div className="mb-6 flex flex-wrap items-end gap-3">
        <label className="flex flex-col gap-1 text-sm">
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
            onChange={(e) => e.target.value && update({ to: e.target.value })}
          />
        </label>
        <label className="flex flex-col gap-1 text-sm">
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
      </div>

      {summary.isError ? (
        <p role="alert" className="text-danger text-sm">
          Không tải được KPI. Thử tải lại trang.
        </p>
      ) : summary.data ? (
        <KpiCards summary={summary.data} />
      ) : (
        <Spinner />
      )}

      <div className="mt-6 grid gap-4 lg:grid-cols-2">
        <div className="lg:col-span-2">
          <RevenueTrendChart rows={trend.data ?? []} status={trend.status} />
        </div>
        <RevenueBarChart
          title="Doanh thu theo danh mục"
          rows={categories.data ?? []}
          status={categories.status}
        />
        <RevenueBarChart title="Doanh thu theo khu vực" rows={regions.data ?? []} status={regions.status} />
        <ChannelPieChart rows={channels.data ?? []} status={channels.status} />
        <RevenueBarChart title="Top 10 sản phẩm" rows={top.data ?? []} status={top.status} horizontal />
      </div>
    </>
  );
}
