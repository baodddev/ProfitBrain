import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { ArrowUpRight, Database, Plus } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { errorMessage } from '@/api/errors';
import { Permissions } from '@/auth/permissions';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorBanner } from '@/components/ui/ErrorBanner';
import { PageHeader } from '@/components/ui/PageHeader';
import { Panel } from '@/components/ui/Panel';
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
      <Button onClick={() => setCreating(true)}>
        <Plus aria-hidden className="size-4" /> Tạo dataset
      </Button>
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
                {
                  label: search ? 'Dataset khớp tìm kiếm' : 'Tổng số dataset',
                  value: formatNumber(datasets.data.totalCount),
                },
                {
                  label: 'Sẵn sàng phân tích',
                  value: formatNumber(readyOnPage),
                  detail: 'Có dữ liệu trên trang này',
                },
                {
                  label: 'Chờ nhập dữ liệu',
                  value: formatNumber(datasets.data.items.length - readyOnPage),
                  detail: 'Trên trang này',
                },
              ]
            : undefined
        }
      />
      <Panel
        title="Bộ dữ liệu bán hàng"
        description="CSV (UTF-8) hoặc Excel (.xlsx), tối đa 50 MB mỗi lần nhập."
        actions={
          <SearchInput value={search} onSearch={setSearch} label="Tìm dataset" placeholder="Tìm theo tên" />
        }
      >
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
            <Table stickyHeader scrollLabel="Bảng bộ dữ liệu bán hàng">
              <THead>
                <Tr>
                  <Th>Tên</Th>
                  <Th>Trạng thái</Th>
                  <Th className="hidden text-right md:table-cell">Số dòng</Th>
                  <Th className="hidden lg:table-cell">Khoảng thời gian</Th>
                  <Th className="hidden lg:table-cell">Nhập gần nhất</Th>
                </Tr>
              </THead>
              <TBody>
                {datasets.data.items.map((d) => (
                  <Tr key={d.id}>
                    <Td>
                      <Link
                        to={`/datasets/${d.id}`}
                        className="text-ink hover:text-accent focus-visible:outline-focus inline-flex max-w-full items-start gap-1.5 font-semibold underline-offset-4 hover:underline focus-visible:outline-2"
                      >
                        <span className="[overflow-wrap:anywhere]">{d.name}</span>
                        <ArrowUpRight aria-hidden className="text-accent mt-0.5 size-3.5 shrink-0" />
                      </Link>
                      {d.description && <div className="text-muted text-label">{d.description}</div>}
                      <dl className="text-muted mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs lg:hidden">
                        {d.rowCount != null && (
                          <div className="md:hidden">
                            <dt className="sr-only">Số dòng</dt>
                            <dd>{formatNumber(d.rowCount)} dòng</dd>
                          </div>
                        )}
                        {d.minDate && (
                          <div>
                            <dt className="sr-only">Khoảng thời gian</dt>
                            <dd>
                              Từ {formatDateOnly(d.minDate)} đến {formatDateOnly(d.maxDate)}
                            </dd>
                          </div>
                        )}
                        {d.lastImportedAt && (
                          <div>
                            <dt className="sr-only">Nhập gần nhất</dt>
                            <dd>Nhập {formatDateTime(d.lastImportedAt)}</dd>
                          </div>
                        )}
                      </dl>
                    </Td>
                    <Td>
                      {d.currentVersionId ? (
                        <Badge tone="success">Sẵn sàng</Badge>
                      ) : (
                        <Badge tone="neutral">Mới tạo</Badge>
                      )}
                    </Td>
                    <Td className="hidden text-right md:table-cell">{formatNumber(d.rowCount)}</Td>
                    <Td className="hidden whitespace-nowrap lg:table-cell">
                      {d.minDate ? `${formatDateOnly(d.minDate)} – ${formatDateOnly(d.maxDate)}` : '—'}
                    </Td>
                    <Td className="hidden whitespace-nowrap lg:table-cell">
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
      </Panel>
      <CreateDatasetDialog open={creating} onOpenChange={setCreating} />
    </>
  );
}
