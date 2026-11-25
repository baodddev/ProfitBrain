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
import { Table, TBody, Td, Th, THead, Tr } from '@/components/ui/Table';
import { formatNumber } from '@/lib/format';
import type { AgentChartSpec } from './types';

const SERIES = [1, 2, 3, 4, 5].map((i) => `var(--color-series-${i})`);
const OTHER = 'var(--color-series-other)';
const compact = new Intl.NumberFormat('vi-VN', { notation: 'compact', maximumFractionDigits: 1 });
const axisTick = { fill: 'var(--color-muted)', fontSize: 13 };
const tooltipStyle = {
  contentStyle: {
    background: 'var(--color-paper-2)',
    border: '1px solid var(--color-rule)',
    borderRadius: 6,
    color: 'var(--color-ink)',
    fontSize: 13,
  },
  labelStyle: { color: 'var(--color-ink)' },
  itemStyle: { color: 'var(--color-ink-2)' },
  formatter: (v: unknown) => formatNumber(Number(v)),
};

/** Biểu đồ agent tạo (x = nhãn, y = giá trị), một chuỗi số liệu; kèm bảng cho người không đọc được màu. */
export function AgentChart({ spec }: { spec: AgentChartSpec }) {
  const rows = spec.data.map((r) => ({ name: String(r[spec.x] ?? ''), value: Number(r[spec.y]) || 0 }));
  return (
    <figure className="rounded-panel border-rule/80 bg-paper-2 shadow-lift mt-3 border p-4">
      {spec.title && <figcaption className="text-ink text-sm font-semibold">{spec.title}</figcaption>}
      {rows.length > 0 && <div className="mt-2 h-56">{chart(spec.type, rows, spec.y)}</div>}
      <details className="border-rule/60 mt-2.5 border-t pt-2">
        <summary className="text-muted hover:text-ink cursor-pointer text-xs font-medium">
          Xem bảng số liệu
        </summary>
        <div className="mt-2">
          <Table
            stickyHeader
            scrollLabel={spec.title || 'Bảng số liệu biểu đồ'}
            maxHeightClassName="max-h-[min(20rem,50dvh)]"
          >
            <THead>
              <Tr>
                <Th>{spec.x}</Th>
                <Th className="text-right">{spec.y}</Th>
              </Tr>
            </THead>
            <TBody>
              {rows.map((r, i) => (
                <Tr key={i}>
                  <Td>{r.name}</Td>
                  <Td className="text-right tabular-nums">{formatNumber(r.value)}</Td>
                </Tr>
              ))}
            </TBody>
          </Table>
        </div>
      </details>
    </figure>
  );
}

function chart(type: AgentChartSpec['type'], rows: { name: string; value: number }[], seriesName: string) {
  if (type === 'pie') {
    // Tối đa 5 lát theo thứ tự màu cố định, phần còn lại gộp "Khác" — không sinh màu mới.
    const head = rows.slice(0, 5).map((r, i) => ({ ...r, fill: SERIES[i] }));
    const rest = rows.slice(5).reduce((s, r) => s + r.value, 0);
    const data = rest > 0 ? [...head, { name: 'Khác', value: rest, fill: OTHER }] : head;
    return (
      <ResponsiveContainer>
        <PieChart>
          <Pie
            data={data}
            dataKey="value"
            nameKey="name"
            innerRadius="55%"
            outerRadius="85%"
            stroke="var(--color-paper)"
            strokeWidth={2}
            isAnimationActive={false}
          >
            {data.map((d) => (
              <Cell key={d.name} fill={d.fill} />
            ))}
          </Pie>
          <Tooltip {...tooltipStyle} />
          <Legend
            verticalAlign="middle"
            align="right"
            layout="vertical"
            iconType="circle"
            formatter={(name: string) => <span className="text-ink-2 text-sm">{name}</span>}
          />
        </PieChart>
      </ResponsiveContainer>
    );
  }

  const axes = (
    <>
      <CartesianGrid stroke="var(--color-rule)" vertical={false} />
      <XAxis
        dataKey="name"
        tick={axisTick}
        tickLine={false}
        axisLine={{ stroke: 'var(--color-rule-2)' }}
        minTickGap={12}
      />
      <YAxis
        tick={axisTick}
        tickLine={false}
        axisLine={false}
        tickFormatter={(v) => compact.format(v)}
        width={56}
      />
    </>
  );
  return (
    <ResponsiveContainer>
      {type === 'line' ? (
        <LineChart data={rows} margin={{ top: 8, right: 16, bottom: 0, left: 0 }}>
          {axes}
          <Tooltip {...tooltipStyle} cursor={{ stroke: 'var(--color-rule-2)' }} />
          <Line
            dataKey="value"
            name={seriesName}
            stroke={SERIES[0]}
            strokeWidth={2}
            dot={
              rows.length <= 36
                ? { r: 4, strokeWidth: 2, stroke: 'var(--color-paper)', fill: SERIES[0] }
                : false
            }
            isAnimationActive={false}
          />
        </LineChart>
      ) : (
        <BarChart data={rows} margin={{ top: 8, right: 16, bottom: 0, left: 0 }} barCategoryGap={2}>
          {axes}
          <Tooltip {...tooltipStyle} cursor={{ fill: 'var(--color-paper-3)' }} />
          <Bar
            dataKey="value"
            name={seriesName}
            fill={SERIES[0]}
            radius={[4, 4, 0, 0]}
            maxBarSize={40}
            isAnimationActive={false}
          />
        </BarChart>
      )}
    </ResponsiveContainer>
  );
}
