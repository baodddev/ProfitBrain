import type { QueryStatus } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Panel } from '@/components/ui/Panel';
import { Skeleton } from '@/components/ui/Skeleton';
import { Table, TBody, Td, Th, THead, Tr } from '@/components/ui/Table';
import { formatNumber, formatShort } from '@/lib/format';
import { CHART_METRICS } from './kpiCatalog';
import type { ChartMetric, MetricRow, TimeseriesGranularity } from './types';

const SERIES = [1, 2, 3, 4, 5].map((i) => `var(--color-series-${i})`);
const OTHER = 'var(--color-series-other)';
const NO_VALUE = '(Không có)';

const compact = new Intl.NumberFormat('vi-VN', { notation: 'compact', maximumFractionDigits: 1 });
const axisTick = { fill: 'var(--color-muted)', fontSize: 13 };

function makeTooltipStyle(metric: ChartMetric) {
  const meta = CHART_METRICS[metric];
  return {
    contentStyle: {
      background: 'var(--color-paper-2)',
      border: '1px solid var(--color-rule)',
      borderRadius: 6,
      color: 'var(--color-ink)',
      fontSize: 13,
    },
    labelStyle: { color: 'var(--color-ink)', fontWeight: 600 },
    itemStyle: { color: 'var(--color-ink-2)' },
    formatter: (v: unknown) => [`${formatNumber(Number(v))}${meta.unit}`, meta.label],
  };
}

const label = (r: MetricRow) => r.key ?? NO_VALUE;

function formatSummaryMetric(value: number, metric: ChartMetric): string {
  return metric === 'orders' ? formatNumber(value) : `${formatShort(value)} ₫`;
}

/** Khung chung: tiêu đề nêu tên chuỗi (một chuỗi → không cần legend), tóm tắt đỉnh/tổng và bảng số liệu cho người không đọc được màu. */
function ChartPanel({
  title,
  rows,
  status,
  metric = 'revenue',
  actions,
  children,
}: {
  title: string;
  rows: MetricRow[];
  status: QueryStatus;
  metric?: ChartMetric;
  actions?: ReactNode;
  children: ReactNode;
}) {
  const total = rows.reduce((sum, r) => sum + (r[metric] ?? 0), 0);
  const topRow = rows.reduce<MetricRow | null>(
    (best, r) => (!best || r[metric] > best[metric] ? r : best),
    null,
  );

  return (
    <Panel title={title} actions={actions}>
      {status === 'pending' ? (
        <Skeleton className="h-64 w-full" />
      ) : status === 'error' ? (
        <p role="alert" className="text-danger text-sm">
          Không tải được biểu đồ.
        </p>
      ) : rows.length === 0 ? (
        <p className="text-muted text-sm">Không có dữ liệu trong kỳ này.</p>
      ) : (
        <>
          <div className="border-rule/60 bg-paper/55 rounded-control mb-4 flex flex-wrap items-center justify-between gap-3 border px-3.5 py-2 text-xs">
            <div className="flex items-center gap-2">
              <span className="text-muted">Tổng cộng ({rows.length} mục):</span>
              <span className="font-display text-ink font-semibold tabular-nums">
                {formatSummaryMetric(total, metric)}
              </span>
            </div>
            {topRow && (
              <div className="flex items-center gap-2">
                <span className="text-muted">Dẫn đầu:</span>
                <span className="text-ink font-medium">{label(topRow)}</span>
                <span className="bg-accent-wash text-accent-strong rounded-tag px-1.5 py-0.5 font-semibold tabular-nums">
                  {formatSummaryMetric(topRow[metric], metric)}
                </span>
              </div>
            )}
          </div>
          {children}
          <details className="border-rule/60 mt-3 border-t pt-2.5">
            <summary className="text-muted hover:text-ink cursor-pointer text-xs font-medium">
              Xem bảng số liệu
            </summary>
            <div className="mt-2">
              <Table
                stickyHeader
                scrollLabel={`Bảng số liệu: ${title}`}
                maxHeightClassName="max-h-[min(20rem,50dvh)]"
              >
                <THead>
                  <Tr>
                    <Th>Nhóm</Th>
                    <Th className="text-right">Doanh thu</Th>
                    <Th className="text-right">Lợi nhuận gộp</Th>
                    <Th className="text-right">Số đơn</Th>
                  </Tr>
                </THead>
                <TBody>
                  {rows.map((r) => (
                    <Tr key={label(r)}>
                      <Td>{label(r)}</Td>
                      <Td className="text-right tabular-nums">{formatNumber(r.revenue)}</Td>
                      <Td className="text-right tabular-nums">{formatNumber(r.grossProfit)}</Td>
                      <Td className="text-right tabular-nums">{formatNumber(r.orders)}</Td>
                    </Tr>
                  ))}
                </TBody>
              </Table>
            </div>
          </details>
        </>
      )}
    </Panel>
  );
}

export function RevenueTrendChart({
  rows,
  status,
  metric = 'revenue',
  granularity = 'month',
  actions,
}: {
  rows: MetricRow[];
  status: QueryStatus;
  metric?: ChartMetric;
  granularity?: TimeseriesGranularity;
  actions?: ReactNode;
}) {
  const title = `${CHART_METRICS[metric].label} theo ${granularity === 'day' ? 'ngày' : 'tháng'}`;
  return (
    <ChartPanel title={title} rows={rows} status={status} metric={metric} actions={actions}>
      <div className="h-52 sm:h-56">
        <ResponsiveContainer>
          <AreaChart data={rows} margin={{ top: 8, right: 16, bottom: 0, left: 0 }}>
            <defs>
              <linearGradient id="pbTrendFill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor={SERIES[0]} stopOpacity={0.25} />
                <stop offset="95%" stopColor={SERIES[0]} stopOpacity={0.0} />
              </linearGradient>
            </defs>
            <CartesianGrid stroke="var(--color-rule)" strokeDasharray="3 3" vertical={false} />
            <XAxis
              dataKey="key"
              tick={axisTick}
              tickLine={false}
              minTickGap={12}
              axisLine={{ stroke: 'var(--color-rule-2)' }}
            />
            <YAxis
              tick={axisTick}
              tickLine={false}
              axisLine={false}
              tickFormatter={(v) => compact.format(v)}
              width={56}
            />
            <Tooltip {...makeTooltipStyle(metric)} cursor={{ stroke: 'var(--color-rule-2)' }} />
            <Area
              type="monotone"
              dataKey={metric}
              stroke={SERIES[0]}
              strokeWidth={2.25}
              fill="url(#pbTrendFill)"
              dot={
                rows.length <= 36
                  ? { r: 3.5, strokeWidth: 2, stroke: 'var(--color-paper-2)', fill: SERIES[0] }
                  : false
              }
              activeDot={{ r: 5 }}
              isAnimationActive={false}
            />
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </ChartPanel>
  );
}

export function RevenueBarChart({
  title,
  rows,
  status,
  horizontal = false,
  metric = 'revenue',
  actions,
}: {
  title: string;
  rows: MetricRow[];
  status: QueryStatus;
  horizontal?: boolean;
  metric?: ChartMetric;
  actions?: ReactNode;
}) {
  const data = rows.map((r) => ({ ...r, name: label(r) }));
  return (
    <ChartPanel title={title} rows={rows} status={status} metric={metric} actions={actions}>
      <div className="h-64">
        <ResponsiveContainer>
          <BarChart
            data={data}
            layout={horizontal ? 'vertical' : 'horizontal'}
            margin={{ top: 8, right: 16, bottom: 0, left: 0 }}
            barCategoryGap={4}
          >
            <CartesianGrid
              stroke="var(--color-rule)"
              strokeDasharray="3 3"
              horizontal={!horizontal}
              vertical={horizontal}
            />
            {horizontal ? (
              <>
                <XAxis
                  type="number"
                  tick={axisTick}
                  tickLine={false}
                  axisLine={false}
                  tickFormatter={(v) => compact.format(v)}
                />
                <YAxis
                  type="category"
                  dataKey="name"
                  tick={axisTick}
                  tickLine={false}
                  axisLine={false}
                  width={168}
                  interval={0}
                  // Tên sản phẩm dài: cắt một dòng thay vì xuống dòng chồng lên thanh bên cạnh
                  tickFormatter={(v: string) => (v.length > 22 ? `${v.slice(0, 21)}…` : v)}
                />
              </>
            ) : (
              <>
                <XAxis
                  dataKey="name"
                  tick={axisTick}
                  tickLine={false}
                  interval={data.length <= 6 ? 0 : 'preserveEnd'}
                  axisLine={{ stroke: 'var(--color-rule-2)' }}
                />
                <YAxis
                  tick={axisTick}
                  tickLine={false}
                  axisLine={false}
                  tickFormatter={(v) => compact.format(v)}
                  width={56}
                />
              </>
            )}
            <Tooltip {...makeTooltipStyle(metric)} cursor={{ fill: 'var(--color-paper-3)' }} />
            <Bar
              dataKey={metric}
              fill={SERIES[0]}
              radius={horizontal ? [0, 4, 4, 0] : [4, 4, 0, 0]}
              maxBarSize={36}
              isAnimationActive={false}
            />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </ChartPanel>
  );
}

/** Tối đa 5 lát theo thứ tự màu cố định; phần còn lại gộp vào "Khác" màu xám — không sinh màu mới. */
export function ChannelPieChart({
  rows,
  status,
  metric = 'revenue',
}: {
  rows: MetricRow[];
  status: QueryStatus;
  metric?: ChartMetric;
}) {
  const head = rows
    .slice(0, 5)
    .map((r, i) => ({ name: label(r), value: Math.max(0, r[metric]), fill: SERIES[i] }));
  const rest = rows.slice(5).reduce((s, r) => s + Math.max(0, r[metric]), 0);
  const data = rest > 0 ? [...head, { name: 'Khác', value: rest, fill: OTHER }] : head;
  const total = data.reduce((s, d) => s + d.value, 0);
  const share = Object.fromEntries(
    data.map((d) => [d.name, total ? Math.round((d.value / total) * 1000) / 10 : 0]),
  );
  const title = `${CHART_METRICS[metric].label} theo kênh`;
  return (
    <ChartPanel title={title} rows={rows} status={status} metric={metric}>
      <div className="grid min-h-56 grid-cols-1 items-center gap-4 py-1 sm:grid-cols-[140px_minmax(0,1fr)]">
        <div className="h-40 w-full sm:h-52">
          <ResponsiveContainer>
            <PieChart>
              <Pie
                data={data}
                dataKey="value"
                nameKey="name"
                innerRadius="58%"
                outerRadius="88%"
                stroke="var(--color-paper-2)"
                strokeWidth={2}
                isAnimationActive={false}
              >
                {data.map((d) => (
                  <Cell key={d.name} fill={d.fill} />
                ))}
              </Pie>
              <Tooltip {...makeTooltipStyle(metric)} />
            </PieChart>
          </ResponsiveContainer>
        </div>
        <ul aria-label="Tỷ trọng theo kênh" className="space-y-3 pr-1">
          {data.map((d) => {
            const pct = share[d.name] ?? 0;
            return (
              <li key={d.name} className="space-y-1 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="flex min-w-0 items-center gap-2">
                    <span
                      aria-hidden
                      className="size-2.5 shrink-0 rounded-full"
                      style={{ backgroundColor: d.fill }}
                    />
                    <span className="text-ink truncate font-medium">{d.name}</span>
                  </span>
                  <span className="text-ink-2 shrink-0 font-semibold tabular-nums">
                    {formatSummaryMetric(d.value, metric)}{' '}
                    <span className="text-muted font-normal">({formatNumber(pct)}%)</span>
                  </span>
                </div>
                <div aria-hidden className="bg-paper-3 h-1.5 w-full overflow-hidden rounded-full">
                  <div
                    className="h-full rounded-full"
                    style={{ width: `${Math.min(100, Math.max(2, pct))}%`, backgroundColor: d.fill }}
                  />
                </div>
              </li>
            );
          })}
        </ul>
      </div>
    </ChartPanel>
  );
}
