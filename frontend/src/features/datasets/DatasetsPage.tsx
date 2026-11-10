import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Database } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { errorMessage } from '@/api/errors';
import { Permissions } from '@/auth/permissions';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorBanner } from '@/components/ui/ErrorBanner';
import { PageHeader } from '@/components/ui/PageHeader';
import { Pagination } from '@/components/ui/Pagination';
import { SearchInput } from '@/components/ui/SearchInput';
import { TableSkeleton } from '@/components/ui/Skeleton';
import { Table, TBody, Td, Th, THead, Tr } from '@/components/ui/Table';
import { Can } from '@/features/me/Can';
import { formatDateOnly, formatDateTime, formatNumber } from '@/lib/format';
import { useListParams } from '@/lib/useListParams';
import { DATASETS_PAGE_SIZE, datasetKeys, listDatasets } from './api';
import { CreateDatasetDialog } from './CreateDatasetDialog';

/** `/datasets` — danh sách dataset bán hàng (tìm kiếm + phân trang theo URL). */
export function DatasetsPage() {
  const { page, search, setPage, setSearch } = useListParams();
  const [creating, setCreating] = useState(false);
  const datasets = useQuery({
    queryKey: datasetKeys.list({ page, search }),
    queryFn: ({ signal }) => listDatasets({ page, search }, signal),
    placeholderData: keepPreviousData,
  });
  const createButton = (
    <Can permission={Permissions.DatasetWrite}>
      <Button onClick={() => setCreating(true)}>Tạo dataset</Button>
    </Can>
  );

  const readyOnPage = datasets.data?.items.filter((d) => d.currentVersionId).length ?? 0;

  return (
    <>
      <PageHeader
        title="Dữ liệu"
        description="Dataset bán hàng dùng cho tổng quan, báo cáo và phân tích AI. Tải file CSV hoặc Excel lên để nhập."
        actions={createButton}
        stats={
          datasets.data
            ? [
                { label: 'Tổng số dataset', value: formatNumber(datasets.data.totalCount) },
                { label: 'Đã có dữ liệu (trang này)', value: formatNumber(readyOnPage) },
              ]
            : undefined
        }
      />
      <div className="rounded-panel border-rule/80 bg-paper-2 shadow-lift mb-5 flex flex-wrap items-center justify-between gap-3 border px-4 py-3">
        <SearchInput value={search} onSearch={setSearch} label="Tìm dataset" placeholder="Tìm theo tên" />
        <span className="text-muted text-xs">
          Hỗ trợ định dạng CSV (UTF-8) và Excel (.xlsx) tối đa 50 MB mỗi lần nhập
        </span>
      </div>
      {datasets.isPending ? (
        <TableSkeleton rows={5} columns={5} label="Đang tải danh sách dataset…" />
      ) : datasets.isError ? (
        <ErrorBanner message={errorMessage(datasets.error)} onRetry={() => void datasets.refetch()} />
      ) : datasets.data.items.length === 0 ? (
        <EmptyState
          icon={Database}
          title={search ? 'Không tìm thấy dataset nào' : 'Chưa có dataset nào'}
          description={search ? undefined : 'Tạo dataset rồi tải file CSV hoặc XLSX lên để bắt đầu.'}
          action={search ? undefined : createButton}
        />
      ) : (
        <div className="space-y-4">
          <Table>
            <THead>
              <Tr>
                <Th>Tên</Th>
                <Th>Trạng thái</Th>
                <Th className="text-right">Số dòng</Th>
                <Th>Khoảng thời gian</Th>
                <Th>Nhập gần nhất</Th>
              </Tr>
            </THead>
            <TBody>
              {datasets.data.items.map((d) => (
                <Tr key={d.id}>
                  <Td>
                    <Link
                      to={`/datasets/${d.id}`}
                      className="text-ink hover:text-accent font-medium underline-offset-4 hover:underline"
                    >
                      {d.name}
                    </Link>
                    {d.description && <div className="text-muted text-label">{d.description}</div>}
                  </Td>
                  <Td>
                    {d.currentVersionId ? (
                      <Badge tone="success">Sẵn sàng</Badge>
                    ) : (
                      <Badge tone="neutral">Mới tạo</Badge>
                    )}
                  </Td>
                  <Td className="text-right">{formatNumber(d.rowCount)}</Td>
                  <Td className="whitespace-nowrap">
                    {d.minDate ? `${formatDateOnly(d.minDate)} – ${formatDateOnly(d.maxDate)}` : '—'}
                  </Td>
                  <Td className="whitespace-nowrap">
                    {d.lastImportedAt ? (
                      formatDateTime(d.lastImportedAt)
                    ) : (
                      <span className="text-muted">Chưa nhập</span>
                    )}
                  </Td>
                </Tr>
              ))}
            </TBody>
          </Table>
          <Pagination
            page={page}
            pageSize={DATASETS_PAGE_SIZE}
            totalCount={datasets.data.totalCount}
            onPageChange={setPage}
          />
        </div>
      )}
      <CreateDatasetDialog open={creating} onOpenChange={setCreating} />
    </>
  );
}
