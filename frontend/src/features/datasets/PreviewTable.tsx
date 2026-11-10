import { useState } from 'react';
import { Input } from '@/components/ui/Input';
import { Table, TBody, Td, Th, THead, Tr } from '@/components/ui/Table';
import { formatDateOnly, formatNumber } from '@/lib/format';
import type { FactRow } from './types';

const COLUMNS: { key: keyof FactRow; label: string; numeric?: boolean }[] = [
  { key: 'txnDate', label: 'Ngày' },
  { key: 'revenue', label: 'Doanh thu', numeric: true },
  { key: 'productCode', label: 'Mã SP' },
  { key: 'productName', label: 'Tên SP' },
  { key: 'category', label: 'Danh mục' },
  { key: 'region', label: 'Khu vực' },
  { key: 'channel', label: 'Kênh' },
  { key: 'customerSegment', label: 'Phân khúc' },
  { key: 'quantity', label: 'Số lượng', numeric: true },
  { key: 'cost', label: 'Giá vốn', numeric: true },
  { key: 'discount', label: 'Chiết khấu', numeric: true },
];

function rowMatchesQuery(row: FactRow, term: string): boolean {
  const haystack = [
    row.txnDate,
    formatDateOnly(row.txnDate),
    row.productCode,
    row.productName,
    row.category,
    row.region,
    row.channel,
    row.customerSegment,
    ...Object.values(row.extra ?? {}),
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();
  return haystack.includes(term);
}

/** Các dòng đã chuẩn hóa của version hiện hành, có tiêu đề cột dính (sticky) và lọc nhanh trên client. */
export function PreviewTable({ rows }: { rows: FactRow[] }) {
  const [filterText, setFilterText] = useState('');
  // Ẩn cột chuẩn không có giá trị nào để bảng gọn; thêm cột của extra.
  const columns = COLUMNS.filter(
    (c) => c.key === 'txnDate' || c.key === 'revenue' || rows.some((r) => r[c.key] != null),
  );
  const extraKeys = [...new Set(rows.flatMap((r) => Object.keys(r.extra ?? {})))];
  const term = filterText.trim().toLowerCase();
  const visibleRows = term ? rows.filter((r) => rowMatchesQuery(r, term)) : rows;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <span className="text-muted text-label">
          Hiển thị {formatNumber(visibleRows.length)}/{formatNumber(rows.length)} dòng ·{' '}
          {formatNumber(columns.length + extraKeys.length)} cột
        </span>
        {rows.length > 1 && (
          <Input
            type="search"
            aria-label="Lọc dòng xem trước"
            placeholder="Lọc nhanh theo sản phẩm, khu vực, ngày…"
            value={filterText}
            onChange={(e) => setFilterText(e.target.value)}
            className="h-8 max-w-xs text-[13px]"
          />
        )}
      </div>
      {visibleRows.length === 0 ? (
        <p role="status" className="border-rule bg-paper-2 text-muted rounded-panel border p-4 text-sm">
          Không có dòng nào khớp với bộ lọc.
        </p>
      ) : (
        <Table
          stickyHeader
          stickyFirstColumn
          scrollLabel="Bảng xem trước dữ liệu"
          maxHeightClassName="max-h-[min(28rem,55dvh)]"
        >
          <THead>
            <Tr>
              {columns.map((c) => (
                <Th key={c.key} className={c.numeric ? 'text-right' : undefined}>
                  {c.label}
                </Th>
              ))}
              {extraKeys.map((k) => (
                <Th key={`extra-${k}`}>{k}</Th>
              ))}
            </Tr>
          </THead>
          <TBody>
            {visibleRows.map((r, i) => (
              <Tr key={i}>
                {columns.map((c) => (
                  <Td key={c.key} className={c.numeric ? 'text-right' : 'whitespace-nowrap'}>
                    {c.key === 'txnDate'
                      ? formatDateOnly(r.txnDate)
                      : c.numeric
                        ? formatNumber(r[c.key] as number | null)
                        : ((r[c.key] as string | null) ?? '—')}
                  </Td>
                ))}
                {extraKeys.map((k) => (
                  <Td key={`extra-${k}`}>
                    <span className="line-clamp-2 w-40 [overflow-wrap:anywhere]" title={r.extra?.[k] ?? undefined}>
                      {r.extra?.[k] ?? '—'}
                    </span>
                  </Td>
                ))}
              </Tr>
            ))}
          </TBody>
        </Table>
      )}
    </div>
  );
}
