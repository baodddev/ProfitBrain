import { Table, TBody, Td, Th, THead, Tr } from '@/components/ui/Table';
import { formatNumber } from '@/lib/format';
import type { ImportErrorReport } from './types';

/** Lỗi của một lần nhập: lỗi cấp file (một câu) hoặc bảng lỗi từng dòng (backend giữ tối đa 1000 lỗi đầu). */
export function ErrorReport({ report }: { report: ImportErrorReport }) {
  if (report.message)
    return (
      <p role="alert" className="bg-danger-wash text-danger rounded-panel px-5 py-4">
        {report.message}
      </p>
    );
  return (
    <div className="space-y-3">
      <p className="text-ink-2">
        {report.totalErrors > report.errors.length
          ? `Hiển thị ${formatNumber(report.errors.length)}/${formatNumber(report.totalErrors)} lỗi đầu tiên. Sửa file rồi tải lên lại.`
          : `${formatNumber(report.totalErrors)} lỗi. Sửa file rồi tải lên lại.`}
      </p>
      <Table>
        <THead>
          <Tr>
            <Th className="text-right">Dòng</Th>
            <Th>Cột</Th>
            <Th>Giá trị</Th>
            <Th>Lỗi</Th>
          </Tr>
        </THead>
        <TBody>
          {report.errors.map((e, i) => (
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
