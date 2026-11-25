import { useState } from 'react';
import { Select } from '@/components/ui/Select';
import { Table, TBody, Td, Th, THead, Tr } from '@/components/ui/Table';
import { formatNumber } from '@/lib/format';
import type { ImportErrorReport } from './types';

/** Lỗi của một lần nhập: lỗi cấp file (một câu) hoặc bảng lỗi từng dòng (backend giữ tối đa 1000 lỗi đầu). */
export function ErrorReport({ report }: { report: ImportErrorReport }) {
  const [columnFilter, setColumnFilter] = useState('');

  if (report.message)
    return (
      <p role="alert" className="bg-danger-wash text-danger rounded-panel px-5 py-4">
        {report.message}
      </p>
    );

  const columns = [...new Set(report.errors.map((e) => e.column).filter((c): c is string => Boolean(c)))];
  const visibleErrors = columnFilter ? report.errors.filter((e) => e.column === columnFilter) : report.errors;

  return (
    <div className="space-y-3">
      <div className="rounded-panel border-danger/30 bg-danger-wash/45 flex flex-wrap items-center justify-between gap-3 border px-4 py-3">
        <p className="text-ink text-sm font-medium">
          {report.totalErrors > report.errors.length
            ? `Hiển thị ${formatNumber(report.errors.length)}/${formatNumber(report.totalErrors)} lỗi đầu tiên. Sửa file rồi tải lên lại.`
            : `${formatNumber(report.totalErrors)} lỗi. Sửa file rồi tải lên lại.`}
        </p>
        {columns.length > 1 && (
          <Select
            aria-label="Lọc theo cột lỗi"
            value={columnFilter}
            onChange={(e) => setColumnFilter(e.target.value)}
            className="h-8 w-auto min-w-44 text-[13px]"
          >
            <option value="">Tất cả cột ({formatNumber(report.errors.length)})</option>
            {columns.map((col) => (
              <option key={col} value={col}>
                {col}
              </option>
            ))}
          </Select>
        )}
      </div>
      <Table stickyHeader maxHeightClassName="max-h-[28rem]">
        <THead>
          <Tr>
            <Th className="text-right">Dòng</Th>
            <Th>Cột</Th>
            <Th>Giá trị</Th>
            <Th>Lỗi</Th>
          </Tr>
        </THead>
        <TBody>
          {visibleErrors.map((e, i) => (
            <Tr key={`${e.row}-${e.column}-${i}`}>
              <Td className="text-right">{formatNumber(e.row)}</Td>
              <Td>{e.column ?? '—'}</Td>
              <Td className="max-w-48 truncate" title={e.value ?? undefined}>
                {e.value ?? '—'}
              </Td>
              <Td className="text-ink">{e.message}</Td>
            </Tr>
          ))}
        </TBody>
      </Table>
    </div>
  );
}
