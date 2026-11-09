import { MessageSquareText, Trash2 } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { NavLink, useNavigate, useParams, useSearchParams } from 'react-router';
import { toast } from 'sonner';
import { errorMessage } from '@/api/errors';
import { Button } from '@/components/ui/Button';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorBanner } from '@/components/ui/ErrorBanner';
import { PageHeader } from '@/components/ui/PageHeader';
import { Select } from '@/components/ui/Select';
import { Skeleton } from '@/components/ui/Skeleton';
import { useDatasetOptions } from '@/features/dashboard/api';
import { cn } from '@/lib/cn';
import { formatDateTime } from '@/lib/format';
import { useCreateSession, useDeleteSession, useSessions } from './api';
import { ChatPanel } from './ChatPanel';
import type { AnalysisSession } from './types';

/** `/analysis/:sessionId?` — danh sách phiên bên trái, khung chat của phiên đang chọn bên phải. */
export function AnalysisPage() {
  const { sessionId } = useParams();
  const navigate = useNavigate();
  const sessions = useSessions();
  const remove = useDeleteSession();
  const [deleting, setDeleting] = useState<AnalysisSession | null>(null);

  const confirmDelete = () => {
    if (!deleting) return;
    const target = deleting;
    remove.mutate(target.id, {
      onSuccess: () => {
        toast.success('Đã xóa phiên phân tích');
        setDeleting(null);
        if (sessionId === target.id) void navigate('/analysis', { replace: true });
      },
      onError: (e) => {
        setDeleting(null);
        toast.error(errorMessage(e));
      },
    });
  };

  return (
    <>
      <PageHeader title="Phân tích AI" description="Hỏi đáp với AI Agent trên một bộ dữ liệu bán hàng." />
      <div className="grid gap-4 lg:grid-cols-[280px_minmax(0,1fr)]">
        <aside className="space-y-4">
          <NewSessionForm />
          {sessions.isPending ? (
            <div role="status" aria-label="Đang tải danh sách phiên…" className="space-y-2">
              <Skeleton className="h-12 w-full" />
              <Skeleton className="h-12 w-full" />
            </div>
          ) : sessions.isError ? (
            <ErrorBanner message="Không tải được danh sách phiên." onRetry={() => void sessions.refetch()} />
          ) : (
            <nav aria-label="Phiên phân tích">
              <ul className="space-y-1">
                {sessions.data.map((s) => (
                  <li key={s.id} className="group relative flex items-center">
                    <NavLink
                      to={`/analysis/${s.id}`}
                      className={({ isActive }) =>
                        cn(
                          'rounded-control block min-w-0 flex-1 py-2 pr-9 pl-3 text-sm transition-colors duration-150',
                          isActive ? 'bg-paper-3 text-ink font-medium' : 'text-ink-2 hover:bg-paper-3',
                        )
                      }
                    >
                      <span className="block truncate">{s.title}</span>
                      <span className="text-muted text-label block truncate">
                        {formatDateTime(s.lastActivityAt)}
                      </span>
                    </NavLink>
                    <button
                      type="button"
                      aria-label={`Xóa phiên ${s.title}`}
                      onClick={() => setDeleting(s)}
                      className="rounded-control text-muted hover:bg-paper-2 hover:text-danger focus-visible:outline-focus absolute right-1.5 grid size-7 place-items-center transition-colors duration-150 focus-visible:outline-2"
                    >
                      <Trash2 aria-hidden className="size-3.5" />
                    </button>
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

      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(open) => !open && setDeleting(null)}
        title={`Xóa phiên ${deleting?.title ?? ''}?`}
        description="Toàn bộ tin nhắn và biểu đồ trong phiên phân tích này sẽ bị xóa."
        confirmLabel="Xóa phiên"
        tone="danger"
        loading={remove.isPending}
        onConfirm={confirmDelete}
      />
    </>
  );
}

function NewSessionForm() {
  const [params] = useSearchParams();
  const datasets = useDatasetOptions();
  const create = useCreateSession();
  const navigate = useNavigate();
  const usable = (datasets.data ?? []).filter((d) => d.currentVersionId);
  const [picked, setPicked] = useState('');
  const requestedDataset = params.get('dataset') ?? '';
  const datasetId = picked || usable.find((d) => d.id === requestedDataset)?.id || usable[0]?.id || '';

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!datasetId) return;
    create.mutate(datasetId, { onSuccess: (s) => void navigate(`/analysis/${s.id}`) });
  };

  return (
    <form onSubmit={submit} className="rounded-panel bg-paper-2 space-y-3 p-4">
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
