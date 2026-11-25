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
      <header className="spotlight-surface rounded-panel flex flex-wrap items-end justify-between gap-4 px-5 py-6 sm:px-7">
        <div>
          <p className="text-spotlight-muted text-caption font-semibold">Báo cáo phân tích điều hành</p>
          <h2 className="mt-2 text-2xl leading-tight font-bold tracking-tight [overflow-wrap:anywhere] sm:text-3xl">
            {r.datasetName}
          </h2>
          <p className="text-spotlight-muted mt-2 text-sm">
            Kỳ phân tích: <strong className="font-semibold">{formatDateOnly(r.from)}</strong> –{' '}
            <strong className="font-semibold">{formatDateOnly(r.to)}</strong>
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
      </header>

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
          <section aria-labelledby="report-kpi-heading">
            <h3 id="report-kpi-heading" className="text-section text-ink mb-3 font-bold">
              Chỉ số của kỳ báo cáo
            </h3>
            <ul className="rounded-panel border-rule bg-paper-2 grid grid-cols-2 overflow-hidden border sm:grid-cols-3">
              {(Object.keys(KPI_CATALOG) as KpiCode[]).map((code, idx) => (
                <li
                  key={code}
                  className={
                    idx === 0
                      ? 'border-rule bg-accent-wash/55 col-span-full flex flex-col-reverse border-b px-5 py-5'
                      : 'border-rule flex min-w-0 flex-col-reverse border-r border-b px-4 py-4'
                  }
                >
                  <span className="text-label text-muted mt-1.5 block font-medium">
                    {KPI_CATALOG[code].label}
                  </span>
                  <span
                    title={formatNumber(r.result!.kpis[code] ?? 0)}
                    className={
                      code === 'revenue'
                        ? 'text-ink font-display text-4xl leading-tight font-semibold tracking-tight [overflow-wrap:anywhere]'
                        : 'text-ink font-display text-2xl leading-tight font-semibold tracking-tight [overflow-wrap:anywhere]'
                    }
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
          </section>
          <Panel
            title="Nhận xét của AI"
            description="Tổng hợp xu hướng trọng yếu và khuyến nghị hành động từ AI Agent"
          >
            <Markdown>{r.result.summary}</Markdown>
          </Panel>
          {r.result.sections.map((s) => (
            <Panel key={s.title} title={s.title}>
              <AgentChart spec={{ ...s.chart, title: '', data: s.table }} />
            </Panel>
          ))}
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
