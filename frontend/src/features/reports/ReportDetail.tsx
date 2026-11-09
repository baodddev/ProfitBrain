import { useQueryClient } from '@tanstack/react-query';
import { Download } from 'lucide-react';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { apiBlob } from '@/api/client';
import { errorMessage } from '@/api/errors';
import { Permissions } from '@/auth/permissions';
import { Button } from '@/components/ui/Button';
import { ErrorBanner } from '@/components/ui/ErrorBanner';
import { Markdown } from '@/components/ui/Markdown';
import { Panel } from '@/components/ui/Panel';
import { KpiCardsSkeleton } from '@/components/ui/Skeleton';
import { Spinner } from '@/components/ui/Spinner';
import { AgentChart } from '@/features/analysis/AgentChart';
import { KPI_CATALOG } from '@/features/dashboard/kpiCatalog';
import type { KpiCode } from '@/features/dashboard/types';
import { Can } from '@/features/me/Can';
import { downloadBlob } from '@/lib/download';
import { formatDateOnly, formatNumber, formatShort } from '@/lib/format';
import { reportKeys, useReport } from './api';
import type { Report } from './types';

const UNIT = { currency: '₫', percent: '%', count: '' } as const;

/** Chi tiết báo cáo: poll khi đang tạo; xong thì KPI, từng section (biểu đồ + bảng), nhận xét của AI và nút tải file. */
export function ReportDetail({ id }: { id: string }) {
  const report = useReport(id);
  const qc = useQueryClient();
  const status = report.data?.status;

  useEffect(() => {
    if (status && status !== 'Pending') void qc.invalidateQueries({ queryKey: reportKeys.list });
  }, [status, qc]);

  if (report.isPending) return <KpiCardsSkeleton label="Đang tải báo cáo…" />;
  if (report.isError)
    return <ErrorBanner message={errorMessage(report.error)} onRetry={() => void report.refetch()} />;

  const r = report.data;
  return (
    <div className="min-w-0 space-y-5">
      <div className="rounded-panel border-rule/80 bg-paper-2 shadow-lift flex flex-wrap items-center justify-between gap-4 border px-6 py-5">
        <div>
          <p className="text-accent text-[11px] font-semibold tracking-wider uppercase">
            Báo cáo phân tích điều hành
          </p>
          <h2 className="font-display text-ink mt-0.5 text-xl font-semibold tracking-tight">
            {r.datasetName}
          </h2>
          <p className="text-muted mt-1 text-sm">
            Kỳ phân tích: <strong className="text-ink-2 font-medium">{formatDateOnly(r.from)}</strong> –{' '}
            <strong className="text-ink-2 font-medium">{formatDateOnly(r.to)}</strong>
            {r.region && ` · Khu vực: ${r.region}`}
          </p>
        </div>
        {r.status === 'Completed' && (
          <Can permission={Permissions.ReportExport}>
            <div className="flex flex-wrap gap-2">
              <DownloadButton report={r} format="pdf" label="Tải PDF" />
              <DownloadButton report={r} format="xlsx" label="Tải Excel" />
            </div>
          </Can>
        )}
      </div>

      {r.status === 'Pending' && (
        <div
          role="status"
          className="rounded-panel border-rule/80 bg-paper-2 text-ink shadow-lift flex items-center gap-3 border px-6 py-6"
        >
          <Spinner className="text-accent size-5" />
          <span className="text-sm">Đang tạo báo cáo, thường mất dưới 1 phút…</span>
        </div>
      )}
      {r.status === 'Failed' && <ErrorBanner message={r.error ?? 'Không tạo được báo cáo.'} />}
      {r.status === 'Completed' && r.result && (
        <>
          <ul className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {(Object.keys(KPI_CATALOG) as KpiCode[]).map((code, idx) => (
              <li
                key={code}
                className={
                  idx === 0
                    ? 'rounded-panel border-accent/35 bg-accent-wash/25 shadow-lift flex flex-col-reverse justify-between border px-4 py-4 sm:col-span-2 lg:col-span-1'
                    : 'rounded-panel border-rule/80 bg-paper-2 shadow-lift flex flex-col-reverse justify-between border px-4 py-4'
                }
              >
                <span className="text-label text-muted mt-1.5 block font-medium">
                  {KPI_CATALOG[code].label}
                </span>
                <span
                  title={formatNumber(r.result!.kpis[code] ?? 0)}
                  className="text-ink font-display text-2xl font-semibold tracking-tight whitespace-nowrap"
                >
                  {KPI_CATALOG[code].format === 'currency'
                    ? formatShort(r.result!.kpis[code] ?? 0)
                    : formatNumber(r.result!.kpis[code] ?? 0)}
                  {UNIT[KPI_CATALOG[code].format] && (
                    <span className="text-muted ml-1 text-sm">{UNIT[KPI_CATALOG[code].format]}</span>
                  )}
                </span>
              </li>
            ))}
          </ul>
          {r.result.sections.map((s) => (
            <Panel key={s.title} title={s.title}>
              <AgentChart spec={{ ...s.chart, title: '', data: s.table }} />
            </Panel>
          ))}
          <Panel
            title="Nhận xét của AI"
            description="Tổng hợp xu hướng trọng yếu và khuyến nghị hành động từ AI Agent"
          >
            <Markdown>{r.result.summary}</Markdown>
          </Panel>
        </>
      )}
    </div>
  );
}

function DownloadButton({
  report,
  format,
  label,
}: {
  report: Report;
  format: 'pdf' | 'xlsx';
  label: string;
}) {
  const [busy, setBusy] = useState(false);
  const download = async () => {
    setBusy(true);
    try {
      const { blob, fileName } = await apiBlob(`/reports/${report.id}/download?format=${format}`);
      downloadBlob(blob, fileName ?? `bao-cao.${format}`);
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Button variant="secondary" size="sm" loading={busy} onClick={() => void download()}>
      <Download aria-hidden className="size-4" />
      {label}
    </Button>
  );
}
