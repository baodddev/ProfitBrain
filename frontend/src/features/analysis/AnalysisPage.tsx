import { MessageSquareText } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { NavLink, useNavigate, useParams } from 'react-router';
import { errorMessage } from '@/api/errors';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { PageHeader } from '@/components/ui/PageHeader';
import { Select } from '@/components/ui/Select';
import { Spinner } from '@/components/ui/Spinner';
import { cn } from '@/lib/cn';
import { useDatasetOptions } from '@/features/dashboard/api';
import { useCreateSession, useSessions } from './api';
import { ChatPanel } from './ChatPanel';

/** `/analysis/:sessionId?` — danh sách phiên bên trái, khung chat của phiên đang chọn bên phải. */
export function AnalysisPage() {
  const { sessionId } = useParams();
  const sessions = useSessions();

  return (
    <>
      <PageHeader
        title="Phân tích AI"
        breadcrumb={['ProfitBrain', 'Phân tích AI']}
        description="Hỏi đáp với AI Agent trên một bộ dữ liệu bán hàng."
      />
      <div className="grid gap-4 lg:grid-cols-[280px_minmax(0,1fr)]">
        <aside className="space-y-4">
          <NewSessionForm />
          {sessions.isPending ? (
            <Spinner />
          ) : sessions.isError ? (
            <p role="alert" className="text-danger text-sm">
              Không tải được danh sách phiên.
            </p>
          ) : (
            <nav aria-label="Phiên phân tích">
              <ul className="space-y-1">
                {sessions.data.map((s) => (
                  <li key={s.id}>
                    <NavLink
                      to={`/analysis/${s.id}`}
                      className={({ isActive }) =>
                        cn(
                          'rounded-control block truncate px-3 py-2 text-sm',
                          isActive ? 'bg-paper-3 text-ink font-medium' : 'text-ink-2 hover:bg-paper-3',
                        )
                      }
                    >
                      {s.title}
                    </NavLink>
                  </li>
                ))}
              </ul>
            </nav>
          )}
        </aside>
        {sessionId ? (
          <ChatPanel key={sessionId} sessionId={sessionId} />
        ) : (
          <EmptyState
            icon={MessageSquareText}
            title={sessions.data?.length ? 'Chọn một phiên phân tích' : 'Chưa có phiên phân tích'}
            description="Chọn dữ liệu rồi bấm “Tạo phiên” để bắt đầu hỏi AI Agent."
          />
        )}
      </div>
    </>
  );
}

function NewSessionForm() {
  const datasets = useDatasetOptions();
  const create = useCreateSession();
  const navigate = useNavigate();
  const usable = (datasets.data ?? []).filter((d) => d.currentVersionId);
  const [picked, setPicked] = useState('');
  const datasetId = picked || usable[0]?.id || '';

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!datasetId) return;
    create.mutate(datasetId, { onSuccess: (s) => navigate(`/analysis/${s.id}`) });
  };

  return (
    <form onSubmit={submit} className="space-y-2">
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
      {create.isError && (
        <p role="alert" className="text-danger text-sm">
          {errorMessage(create.error)}
        </p>
      )}
      <Button type="submit" className="w-full" loading={create.isPending} disabled={!datasetId}>
        Tạo phiên
      </Button>
    </form>
  );
}
