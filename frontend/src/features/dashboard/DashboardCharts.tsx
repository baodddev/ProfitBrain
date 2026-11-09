import type { QueryStatus } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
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
import { formatNumber } from '@/lib/format';
import type { ChartMetric, MetricRow, TimeseriesGranularity } from './types';

const SERIES = [1, 2, 3, 4, 5].map((i) => `var(--color-series-${i})`);
const OTHER = 'var(--color-series-other)';
const NO_VALUE = '(Không có)';

export const CHART_METRICS: Record<ChartMetric, { label: string; unit: string }> = {
  revenue: { label: 'Doanh thu', unit: ' ₫' },
  grossProfit: { label: 'Lợi nhuận gộp', unit: ' ₫' },
  orders: { label: 'Số đơn', unit: '' },
};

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
    labelStyle: { color: 'var(--color-ink)' },
    itemStyle: { color: 'var(--color-ink-2)' },
    formatter: (v: unknown) => [`${formatNumber(Number(v))}${meta.unit}`, meta.label],
  };
}

const label = (r: MetricRow) => r.key ?? NO_VALUE;

/** Khung chung: tiêu đề nêu tên chuỗi (một chuỗi → không cần legend) và bảng số liệu cho người không đọc được màu. */
function ChartPanel({
  title,
  rows,
  status,
  actions,
  children,
}: {
  title: string;
  rows: MetricRow[];
  status: QueryStatus;
  actions?: ReactNode;
  children: ReactNode;
}) {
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
          <div className="h-64">{children}</div>
          <details className="mt-3">
            <summary className="text-muted cursor-pointer text-sm">Xem bảng số liệu</summary>
            <div className="mt-2">
              <Table>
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
    <ChartPanel title={title} rows={rows} status={status} actions={actions}>
      <ResponsiveContainer>
        <LineChart data={rows} margin={{ top: 8, right: 16, bottom: 0, left: 0 }}>
          <CartesianGrid stroke="var(--color-rule)" vertical={false} />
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
          <Line
            dataKey={metric}
            stroke={SERIES[0]}
            strokeWidth={2}
            dot={
              rows.length <= 36
                ? { r: 4, strokeWidth: 2, stroke: 'var(--color-paper-2)', fill: SERIES[0] }
                : false
            }
            activeDot={{ r: 5 }}
            isAnimationActive={false}
          />
        </LineChart>
      </ResponsiveContainer>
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
    <ChartPanel title={title} rows={rows} status={status} actions={actions}>
      <ResponsiveContainer>
        <BarChart
          data={data}
          layout={horizontal ? 'vertical' : 'horizontal'}
          margin={{ top: 8, right: 16, bottom: 0, left: 0 }}
          barCategoryGap={2}
        >
          <CartesianGrid stroke="var(--color-rule)" horizontal={!horizontal} vertical={horizontal} />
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
            maxBarSize={40}
            isAnimationActive={false}
          />
        </BarChart>
      </ResponsiveContainer>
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
    <ChartPanel title={title} rows={rows} status={status}>
      <ResponsiveContainer>
        <PieChart>
          <Pie
            data={data}
            dataKey="value"
            nameKey="name"
            innerRadius="55%"
            outerRadius="85%"
            stroke="var(--color-paper-2)"
            strokeWidth={2}
            isAnimationActive={false}
          >
            {data.map((d) => (
              <Cell key={d.name} fill={d.fill} />
            ))}
          </Pie>
          <Tooltip {...makeTooltipStyle(metric)} />
          <Legend
            verticalAlign="middle"
            align="right"
            layout="vertical"
            iconType="circle"
            formatter={(name: string) => (
              <span className="text-ink-2 text-sm">
                {name} · {formatNumber(share[name])}%
              </span>
            )}
          />
        </PieChart>
      </ResponsiveContainer>
    </ChartPanel>
  );
}
