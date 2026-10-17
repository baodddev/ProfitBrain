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

/** Các dòng đã chuẩn hóa của version hiện hành. */
export function PreviewTable({ rows }: { rows: FactRow[] }) {
  // Ẩn cột chuẩn không có giá trị nào để bảng gọn; thêm cột của extra.
  const columns = COLUMNS.filter(
    (c) => c.key === 'txnDate' || c.key === 'revenue' || rows.some((r) => r[c.key] != null),
  );
  const extraKeys = [...new Set(rows.flatMap((r) => Object.keys(r.extra ?? {})))];

  return (
    <Table>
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
        {rows.map((r, i) => (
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
              <Td key={`extra-${k}`}>{r.extra?.[k] ?? '—'}</Td>
            ))}
          </Tr>
        ))}
      </TBody>
    </Table>
  );
}
