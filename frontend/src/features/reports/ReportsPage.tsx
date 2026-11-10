import { FileText } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { NavLink, useNavigate, useParams } from 'react-router';
import { errorMessage } from '@/api/errors';
import { Permissions } from '@/auth/permissions';
import { Badge, type BadgeTone } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorBanner } from '@/components/ui/ErrorBanner';
import { Input } from '@/components/ui/Input';
import { PageHeader } from '@/components/ui/PageHeader';
import { Select } from '@/components/ui/Select';
import { Skeleton } from '@/components/ui/Skeleton';
import { useBreakdown, useDatasetOptions } from '@/features/dashboard/api';
import { Can } from '@/features/me/Can';
import { cn } from '@/lib/cn';
import { formatDateOnly, formatDateTime } from '@/lib/format';
import { useCreateReport, useReports } from './api';
import { ReportDetail } from './ReportDetail';
import type { ReportStatus } from './types';

const STATUS: Record<ReportStatus, { label: string; tone: BadgeTone }> = {
  Pending: { label: 'Đang tạo', tone: 'info' },
  Completed: { label: 'Hoàn tất', tone: 'success' },
  Failed: { label: 'Thất bại', tone: 'danger' },
};

/** `/reports/:reportId?` — form tạo + danh sách báo cáo bên trái, chi tiết báo cáo đang chọn bên phải. */
export function ReportsPage() {
  const { reportId } = useParams();
  const reports = useReports();

  return (
    <>
      <PageHeader
        title="Báo cáo"
        description="Báo cáo điều hành kinh doanh do AI Agent tổng hợp, phân tích xu hướng, cơ cấu và xuất bản sang PDF hoặc Excel."
      />
      <div className="grid gap-5 lg:grid-cols-[300px_minmax(0,1fr)]">
        <aside className="rounded-panel border-rule/80 bg-paper-2 shadow-lift flex flex-col justify-between overflow-hidden border">
          <div>
            <Can permission={Permissions.ReportExport}>
              <NewReportForm />
            </Can>
            <div className="border-rule/70 border-t p-3">
              <p className="text-muted mb-2 px-2 text-[11px] font-semibold tracking-wider uppercase">
                Danh mục báo cáo {reports.data ? `(${reports.data.length})` : ''}
              </p>
              {reports.isPending ? (
                <div role="status" aria-label="Đang tải danh sách báo cáo…" className="space-y-2">
                  <Skeleton className="h-14 w-full" />
                  <Skeleton className="h-14 w-full" />
                </div>
              ) : reports.isError ? (
                <ErrorBanner
                  message="Không tải được danh sách báo cáo."
                  onRetry={() => void reports.refetch()}
                />
              ) : (
                <nav aria-label="Danh sách báo cáo">
                  <ul className="space-y-1">
                    {reports.data.map((r) => (
                      <li key={r.id}>
                        <NavLink
                          to={`/reports/${r.id}`}
                          className={({ isActive }) =>
                            cn(
                              'rounded-control relative block px-3 py-2.5 text-sm transition-colors duration-150',
                              isActive
                                ? 'bg-paper-3 text-ink before:bg-accent before:absolute before:inset-y-2 before:left-0 before:w-1 before:rounded-full'
                                : 'text-ink-2 hover:bg-paper-3/65',
                            )
                          }
                        >
                          <span className="flex items-center justify-between gap-2">
                            <span className="truncate font-medium">{r.datasetName}</span>
                            <Badge tone={STATUS[r.status].tone}>{STATUS[r.status].label}</Badge>
                          </span>
                          <span className="text-muted text-label mt-0.5 block truncate">
                            {formatDateOnly(r.from)} – {formatDateOnly(r.to)}
                            {r.region ? ` · ${r.region}` : ''}
                          </span>
                          <span className="text-muted text-label block">{formatDateTime(r.createdAt)}</span>
                        </NavLink>
                      </li>
                    ))}
                  </ul>
                </nav>
              )}
            </div>
          </div>
          <div className="border-rule/60 bg-paper-3/35 text-muted border-t px-4 py-3 text-xs leading-relaxed">
            Báo cáo hoàn tất có thể tải xuống dưới định dạng PDF trình bày điều hành hoặc bảng tính Excel đa
            sheet.
          </div>
        </aside>
        {reportId ? (
          <ReportDetail key={reportId} id={reportId} />
        ) : (
          <EmptyState
            icon={FileText}
            eyebrow="Trung tâm báo cáo điều hành"
            title={reports.data?.length ? 'Chọn một báo cáo' : 'Chưa có báo cáo'}
            description="Chọn dữ liệu và kỳ ở cột bên trái rồi bấm “Tạo báo cáo” để AI tổng hợp 7 chỉ số KPI, biểu đồ phân rã và bản nhận định chiến lược."
          />
        )}
      </div>
    </>
  );
}

function NewReportForm() {
  const datasets = useDatasetOptions();
  const create = useCreateReport();
  const navigate = useNavigate();
  const lastYear = new Date().getFullYear() - 1;
  const usable = (datasets.data ?? []).filter((d) => d.currentVersionId);
  const [picked, setPicked] = useState('');
  const [from, setFrom] = useState(`${lastYear}-01-01`);
  const [to, setTo] = useState(`${lastYear}-12-31`);
  const [region, setRegion] = useState('');
  const [rangeError, setRangeError] = useState<string | null>(null);
  const selectedDataset = usable.find((d) => d.id === picked) ?? usable[0];
  const datasetId = selectedDataset?.id ?? '';
  const regions = useBreakdown(
    datasetId && from && to && from <= to ? { datasetId, from, to } : null,
    'region',
  );
  // Đổi dataset/kỳ mà khu vực đã chọn không còn trong danh sách thì coi như "Tất cả", đúng như ô chọn đang hiện.
  const effectiveRegion = regions.data?.some((r) => r.key === region) ? region : '';

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!datasetId) return;
    if (from > to) {
      setRangeError('Ngày bắt đầu phải trước ngày kết thúc.');
      return;
    }
    setRangeError(null);
    create.mutate(
      { datasetId, from, to, region: effectiveRegion || undefined },
      { onSuccess: ({ id }) => void navigate(`/reports/${id}`) },
    );
  };

  return (
    <form onSubmit={submit} className="space-y-3 p-4">
      <div className="flex items-center justify-between gap-2">
        <p className="text-ink text-sm font-semibold">Tạo báo cáo mới</p>
        {selectedDataset?.minDate && selectedDataset?.maxDate && (
          <button
            type="button"
            onClick={() => {
              setFrom(selectedDataset.minDate!);
              setTo(selectedDataset.maxDate!);
              setRangeError(null);
            }}
            className="text-accent hover:text-accent-strong text-label font-medium hover:underline"
          >
            Theo kỳ dữ liệu
          </button>
        )}
      </div>
      <label className="flex flex-col gap-1 text-sm">
        <span className="text-muted">Dữ liệu</span>
        <Select value={datasetId} onChange={(e) => setPicked(e.target.value)} disabled={!usable.length}>
          {usable.length === 0 && <option value="">Chưa có dữ liệu sẵn sàng</option>}
          {usable.map((d) => (
            <option key={d.id} value={d.id}>
              {d.name}
            </option>
          ))}
        </Select>
      </label>
      <div className="grid grid-cols-2 gap-2">
        <label className="flex flex-col gap-1 text-sm">
          <span className="text-muted">Từ ngày</span>
          <Input
            type="date"
            value={from}
            onChange={(e) => {
              setFrom(e.target.value);
              setRangeError(null);
            }}
            required
          />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          <span className="text-muted">Đến ngày</span>
          <Input
            type="date"
            value={to}
            onChange={(e) => {
              setTo(e.target.value);
              setRangeError(null);
            }}
            required
          />
        </label>
      </div>
      <label className="flex flex-col gap-1 text-sm">
        <span className="text-muted">Khu vực</span>
        <Select value={effectiveRegion} onChange={(e) => setRegion(e.target.value)}>
          <option value="">Tất cả</option>
          {(regions.data ?? [])
            .filter((r) => r.key)
            .map((r) => (
              <option key={r.key} value={r.key!}>
                {r.key}
              </option>
            ))}
        </Select>
      </label>
      {(rangeError || create.isError) && (
        <p role="alert" className="text-danger text-sm">
          {rangeError ?? errorMessage(create.error)}
        </p>
      )}
      <Button type="submit" className="w-full" loading={create.isPending} disabled={!datasetId}>
        Tạo báo cáo
      </Button>
    </form>
  );
}
