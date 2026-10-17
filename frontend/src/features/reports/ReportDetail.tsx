import { Download } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { apiBlob } from '@/api/client';
import { errorMessage } from '@/api/errors';
import { Permissions } from '@/auth/permissions';
import { Button } from '@/components/ui/Button';
import { Markdown } from '@/components/ui/Markdown';
import { Panel } from '@/components/ui/Panel';
import { Spinner } from '@/components/ui/Spinner';
import { AgentChart } from '@/features/analysis/AgentChart';
import { KPI_CATALOG } from '@/features/dashboard/kpiCatalog';
import type { KpiCode } from '@/features/dashboard/types';
import { Can } from '@/features/me/Can';
import { downloadBlob } from '@/lib/download';
import { formatDateOnly, formatNumber } from '@/lib/format';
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

  if (report.isPending) return <Spinner />;
  if (report.isError)
    return (
      <p role="alert" className="text-danger text-sm">
        {errorMessage(report.error)}
      </p>
    );

  const r = report.data;
  return (
    <div className="min-w-0 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-display text-ink text-lg font-semibold">{r.datasetName}</h2>
          <p className="text-muted text-sm">
            {formatDateOnly(r.from)} – {formatDateOnly(r.to)}
            {r.region && ` · ${r.region}`}
          </p>
        </div>
        {r.status === 'Completed' && (
          <Can permission={Permissions.ReportExport}>
            <div className="flex gap-2">
              <DownloadButton report={r} format="pdf" label="Tải PDF" />
              <DownloadButton report={r} format="xlsx" label="Tải Excel" />
            </div>
          </Can>
        )}
      </div>

      {r.status === 'Pending' && (
        <p className="text-muted flex items-center gap-2 text-sm">
          <Spinner /> Đang tạo báo cáo, thường mất dưới 1 phút…
        </p>
      )}
      {r.status === 'Failed' && (
        <p role="alert" className="text-danger text-sm">
          {r.error ?? 'Không tạo được báo cáo.'}
        </p>
      )}
      {r.status === 'Completed' && r.result && (
        <>
          <ul className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {(Object.keys(KPI_CATALOG) as KpiCode[]).map((code) => (
              <li key={code} className="rounded-panel border-rule bg-paper-2 border px-4 py-3">
                <span className="text-label text-muted block font-mono uppercase">
                  {KPI_CATALOG[code].label}
                </span>
                <span className="text-ink font-mono font-medium">
                  {formatNumber(r.result!.kpis[code] ?? 0)}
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
          <Panel title="Nhận xét của AI">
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
