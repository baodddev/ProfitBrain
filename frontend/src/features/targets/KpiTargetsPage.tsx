import { useState, type FormEvent } from 'react';
import { toast } from 'sonner';
import { errorMessage } from '@/api/errors';
import { Button } from '@/components/ui/Button';
import { Field } from '@/components/ui/Field';
import { Input } from '@/components/ui/Input';
import { PageHeader } from '@/components/ui/PageHeader';
import { Panel } from '@/components/ui/Panel';
import { Select } from '@/components/ui/Select';
import { Spinner } from '@/components/ui/Spinner';
import { useDatasetOptions } from '@/features/dashboard/api';
import { KPI_CATALOG } from '@/features/dashboard/kpiCatalog';
import { formatShort } from '@/lib/format';
import { TARGETABLE_KPIS, useKpiTargets, useSaveKpiTargets, type KpiTarget, type TargetableKpi } from './api';

function thisMonth() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

/** Mục tiêu tháng cho 4 KPI cộng dồn; job mỗi giờ cảnh báo khi KPI chậm hơn tiến độ. */
export function KpiTargetsPage() {
  const datasets = useDatasetOptions();
  const usable = (datasets.data ?? []).filter((d) => d.currentVersionId);
  const [picked, setPicked] = useState('');
  const [monthInput, setMonthInput] = useState(thisMonth());
  const datasetId = picked || usable[0]?.id || '';
  const month = monthInput ? `${monthInput}-01` : '';
  const targets = useKpiTargets(datasetId, month);

  return (
    <>
      <PageHeader
        title="Mục tiêu KPI"
        description="Đặt mục tiêu tháng; mỗi giờ hệ thống so với tiến độ và gửi thông báo khi KPI đang chậm. Để trống một ô để bỏ mục tiêu đó."
      />
      <Panel>
        <div className="space-y-5">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Dữ liệu" htmlFor="target-dataset">
              <Select
                id="target-dataset"
                value={datasetId}
                onChange={(e) => setPicked(e.target.value)}
                disabled={!usable.length}
              >
                {usable.length === 0 && <option value="">Chưa có dữ liệu sẵn sàng</option>}
                {usable.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Tháng" htmlFor="target-month">
              <Input
                id="target-month"
                type="month"
                value={monthInput}
                onChange={(e) => setMonthInput(e.target.value)}
                required
              />
            </Field>
          </div>
          {targets.isError ? (
            <p role="alert" className="text-danger text-sm">
              {errorMessage(targets.error)}
            </p>
          ) : targets.data ? (
            // key: đổi dataset/tháng hoặc tải lại sau khi lưu thì nạp lại ô nhập từ server.
            <TargetForm
              key={`${datasetId}:${month}:${targets.dataUpdatedAt}`}
              datasetId={datasetId}
              month={month}
              saved={targets.data}
            />
          ) : (
            datasetId && month && <Spinner />
          )}
        </div>
      </Panel>
    </>
  );
}

function TargetForm({ datasetId, month, saved }: { datasetId: string; month: string; saved: KpiTarget[] }) {
  const save = useSaveKpiTargets();
  const [values, setValues] = useState(() => {
    const initial: Record<TargetableKpi, string> = { revenue: '', gross_profit: '', orders: '', units: '' };
    for (const t of saved) initial[t.kpiCode] = String(t.target);
    return initial;
  });
  const [saving, setSaving] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await save(datasetId, month, saved, values);
      toast.success('Đã lưu mục tiêu');
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={(e) => void submit(e)} className="space-y-5">
      <div className="grid gap-4 sm:grid-cols-2">
        {TARGETABLE_KPIS.map((code) => (
          <Field
            key={code}
            label={KPI_CATALOG[code].label}
            htmlFor={`target-${code}`}
            // Đọc lại số vừa gõ ("= 24 tỷ") vì số tiền VND dài khó đếm chữ số
            hint={Number(values[code]) > 0 ? `= ${formatShort(Number(values[code]))}` : undefined}
          >
            <Input
              id={`target-${code}`}
              type="number"
              min={1}
              step="any"
              inputMode="decimal"
              value={values[code]}
              onChange={(e) => setValues((v) => ({ ...v, [code]: e.target.value }))}
            />
          </Field>
        ))}
      </div>
      <Button type="submit" loading={saving}>
        Lưu
      </Button>
    </form>
  );
}
