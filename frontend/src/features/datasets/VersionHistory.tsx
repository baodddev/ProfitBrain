import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router';
import { errorMessage } from '@/api/errors';
import { Badge } from '@/components/ui/Badge';
import { Pagination } from '@/components/ui/Pagination';
import { Spinner } from '@/components/ui/Spinner';
import { Table, TBody, Td, Th, THead, Tr } from '@/components/ui/Table';
import { formatBytes, formatDateTime, formatNumber } from '@/lib/format';
import { datasetKeys, listVersions, VERSIONS_PAGE_SIZE } from './api';
import { VersionStatusBadge } from './VersionStatusBadge';

/** Các lần tải file lên của một dataset, mới nhất trước. */
export function VersionHistory({ datasetId }: { datasetId: string }) {
  const [page, setPage] = useState(1);
  const versions = useQuery({
    queryKey: datasetKeys.versions(datasetId, page),
    queryFn: ({ signal }) => listVersions(datasetId, page, signal),
    placeholderData: keepPreviousData,
  });
  if (versions.isPending) return <Spinner />;
  if (versions.isError)
    return (
      <p role="alert" className="text-danger text-sm">
        {errorMessage(versions.error)}
      </p>
    );
  if (versions.data.items.length === 0) return <p className="text-muted">Chưa có lần tải lên nào.</p>;
  return (
    <div className="space-y-3">
      <Table>
        <THead>
          <Tr>
            <Th>File</Th>
            <Th>Trạng thái</Th>
            <Th className="text-right">Số dòng</Th>
            <Th>Tải lên</Th>
          </Tr>
        </THead>
        <TBody>
          {versions.data.items.map((v) => (
            <Tr key={v.id}>
              <Td>
                <Link
                  to={`/datasets/${datasetId}/versions/${v.id}`}
                  className="text-ink hover:text-accent font-medium [overflow-wrap:anywhere] underline-offset-4 hover:underline"
                >
                  {v.originalFileName}
                </Link>
                <div className="text-muted text-label">
                  {v.format.toUpperCase()} · {formatBytes(v.fileSize)}
                </div>
              </Td>
              <Td>
                <span className="flex flex-wrap gap-1">
                  <VersionStatusBadge status={v.status} />
                  {v.isCurrent && <Badge tone="success">Đang dùng</Badge>}
                </span>
              </Td>
              <Td className="text-right">{formatNumber(v.rowCount)}</Td>
              <Td className="whitespace-nowrap">{formatDateTime(v.createdAt)}</Td>
            </Tr>
          ))}
        </TBody>
      </Table>
      <Pagination
        page={page}
        pageSize={VERSIONS_PAGE_SIZE}
        totalCount={versions.data.totalCount}
        onPageChange={setPage}
      />
    </div>
  );
}
