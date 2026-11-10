import { Bot, Code2, ShieldCheck, Sparkles, ThumbsDown, ThumbsUp } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { Button } from '@/components/ui/Button';
import { CopyButton } from '@/components/ui/CopyButton';
import { ErrorBanner } from '@/components/ui/ErrorBanner';
import { inputClass } from '@/components/ui/Input';
import { Markdown } from '@/components/ui/Markdown';
import { Spinner } from '@/components/ui/Spinner';
import { cn } from '@/lib/cn';
import { AgentChart } from './AgentChart';
import { useFeedback, useMessages } from './api';
import type { AnalysisMessage } from './types';
import { useChat } from './useChat';

const MAX_QUESTION = 2000;

const PROMPT_STARTERS = [
  'Tổng doanh thu và lợi nhuận gộp theo từng tháng?',
  'Top 5 sản phẩm mang lại doanh thu cao nhất?',
  'So sánh doanh thu và số đơn giữa các khu vực?',
  'Kênh bán hàng nào có tỷ trọng doanh thu lớn nhất?',
] as const;

export function ChatPanel({ sessionId }: { sessionId: string }) {
  const messages = useMessages(sessionId);
  const chat = useChat(sessionId);
  const [question, setQuestion] = useState('');
  const listRef = useRef<HTMLOListElement>(null);

  const list = messages.data ?? [];

  useEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [list.length, chat.live?.text, chat.live?.step, chat.live?.charts.length]);

  const submit = (e?: FormEvent) => {
    e?.preventDefault();
    const content = question.trim();
    if (!content || chat.busy) return;
    setQuestion('');
    void chat.send(content);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) submit(e);
  };

  const isEmptySession = !messages.isPending && !messages.isError && list.length === 0 && !chat.live;

  return (
    <section className="rounded-panel border-rule bg-paper-2 flex min-h-[65vh] min-w-0 flex-col overflow-hidden border">
      <header className="border-rule bg-paper-3/40 flex flex-wrap items-center justify-between gap-2 border-b px-4 py-4 sm:px-6">
        <div className="flex items-center gap-2.5">
          <span
            aria-hidden
            className="bg-accent-wash border-accent/25 text-accent rounded-control flex size-7 items-center justify-center border"
          >
            <Bot className="size-4" />
          </span>
          <div>
            <p className="text-ink text-sm font-semibold">ProfitBrain AI Analyst</p>
            <p className="text-muted text-xs">Tự động sinh truy vấn SQL, bảng tổng hợp và biểu đồ</p>
          </div>
        </div>
        <span className="border-rule bg-paper-2 text-muted inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium">
          <ShieldCheck aria-hidden className="text-accent size-3.5" />
          Truy vấn SELECT chỉ đọc
        </span>
      </header>

      <ol
        ref={listRef}
        className="flex-1 space-y-5 overflow-y-auto px-4 py-5 sm:px-6 lg:max-h-[65dvh]"
        aria-live="polite"
      >
        {messages.isPending && <Spinner />}
        {messages.isError && (
          <ErrorBanner message="Không tải được tin nhắn." onRetry={() => void messages.refetch()} />
        )}
        {isEmptySession && (
          <li className="py-6">
            <div className="space-y-4">
              <div className="flex items-center gap-2">
                <Sparkles aria-hidden className="text-accent size-4" />
                <p className="text-ink text-sm font-medium">Gợi ý câu hỏi phân tích nhanh</p>
              </div>
              <div className="grid gap-2.5 sm:grid-cols-2">
                {PROMPT_STARTERS.map((starter) => (
                  <button
                    key={starter}
                    type="button"
                    disabled={chat.busy}
                    onClick={() => void chat.send(starter)}
                    className="rounded-control border-rule/80 bg-paper-3/80 text-ink-2 hover:border-accent/40 hover:bg-accent-wash hover:text-ink focus-visible:outline-focus border px-3.5 py-3 text-left text-sm transition-colors duration-150 focus-visible:outline-2"
                  >
                    {starter}
                  </button>
                ))}
              </div>
            </div>
          </li>
        )}
        {list.map((m, i) =>
          // Câu trả lời đang stream của chính lượt này đã hiện ở khối live bên dưới.
          chat.live && m.status === 'Streaming' ? null : (
            <li key={m.id}>
              {m.role === 'user' ? (
                <div className="flex justify-end">
                  <p className="border-accent/30 bg-accent-wash/55 text-ink rounded-panel max-w-[82%] border px-4 py-2.5 text-sm font-medium whitespace-pre-wrap">
                    {m.content}
                  </p>
                </div>
              ) : (
                <Answer
                  message={m}
                  sessionId={sessionId}
                  busy={chat.busy}
                  onRetry={() => {
                    const prev = list[i - 1];
                    if (prev?.role === 'user') void chat.send(prev.content);
                  }}
                />
              )}
            </li>
          ),
        )}
        {chat.live && (
          <li>
            <article className="rounded-panel border-rule/80 bg-paper/65 space-y-3 border p-4">
              {chat.live.step && (
                <p role="status" className="text-muted flex items-center gap-2 text-sm">
                  <Spinner /> {chat.live.step}
                </p>
              )}
              {chat.live.text && <p className="text-ink text-sm whitespace-pre-wrap">{chat.live.text}</p>}
              {chat.live.charts.map((c, k) => (
                <AgentChart key={k} spec={c} />
              ))}
            </article>
          </li>
        )}
      </ol>

      <form onSubmit={submit} className="border-rule bg-paper-3/40 space-y-2.5 border-t px-4 py-4 sm:px-6">
        {chat.error && (
          <p role="alert" className="text-danger text-sm">
            {chat.error}
          </p>
        )}
        <label htmlFor="question" className="sr-only">
          Câu hỏi
        </label>
        <textarea
          id="question"
          rows={2}
          maxLength={MAX_QUESTION}
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          onKeyDown={onKeyDown}
          placeholder="Hỏi về doanh thu, lợi nhuận, khu vực… (Enter để gửi, Shift+Enter xuống dòng)"
          className={cn(inputClass, 'h-auto resize-y py-2.5')}
        />
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-muted text-label">
            {question.length}/{MAX_QUESTION}
          </span>
          <div className="flex gap-2">
            {chat.busy && (
              <Button variant="secondary" onClick={chat.cancel}>
                Huỷ
              </Button>
            )}
            <Button type="submit" disabled={chat.busy || !question.trim()}>
              Gửi
            </Button>
          </div>
        </div>
      </form>
    </section>
  );
}

function Answer({
  message,
  sessionId,
  busy,
  onRetry,
}: {
  message: AnalysisMessage;
  sessionId: string;
  busy: boolean;
  onRetry: () => void;
}) {
  const feedback = useFeedback(sessionId);

  if (message.status === 'Failed')
    return (
      <article className="rounded-panel border-danger/30 bg-danger-wash/50 flex items-center gap-3 border px-4 py-3">
        <p className="text-danger text-sm">Không trả lời được.</p>
        <Button size="sm" variant="secondary" disabled={busy} onClick={onRetry}>
          Thử lại
        </Button>
      </article>
    );
  if (message.status === 'Cancelled')
    return (
      <article className="rounded-panel border-rule/70 bg-paper/50 border px-4 py-3">
        <p className="text-muted text-sm">Đã huỷ.</p>
      </article>
    );
  if (message.status === 'Streaming')
    return (
      <article className="rounded-panel border-rule/70 bg-paper/50 border px-4 py-3">
        <p className="text-muted text-sm">Đang trả lời…</p>
      </article>
    );

  const sql = message.artifacts?.sql ?? [];
  const vote = (value: 1 | -1) => feedback.mutate({ messageId: message.id, value });
  return (
    <article className="rounded-panel border-rule/80 bg-paper/60 space-y-3 border p-4 sm:p-5">
      <div className="border-rule/60 flex items-center justify-between gap-2 border-b pb-2.5">
        <div className="flex items-center gap-2">
          <Sparkles aria-hidden className="text-accent size-4" />
          <span className="text-ink text-xs font-semibold">Phân tích từ ProfitBrain AI</span>
        </div>
        {sql.length > 0 && (
          <span className="bg-paper-3 text-muted rounded-tag inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium">
            <Code2 aria-hidden className="size-3" />
            {sql.length} truy vấn SQL
          </span>
        )}
      </div>

      <Markdown>{message.content}</Markdown>
      {(message.artifacts?.charts ?? []).map((c, k) => (
        <AgentChart key={k} spec={c} />
      ))}
      {sql.length > 0 && (
        <details className="border-rule/60 border-t pt-2.5">
          <summary className="text-muted hover:text-ink cursor-pointer text-xs font-medium">Xem SQL</summary>
          {sql.map((q, k) => (
            <div key={k} className="border-rule/80 bg-paper-3/80 rounded-control mt-2 overflow-hidden border">
              <div className="border-rule/60 flex items-center justify-between border-b px-3 py-1.5">
                <span className="text-muted text-label font-medium">SQL</span>
                <CopyButton text={q} label="Sao chép SQL" />
              </div>
              <pre tabIndex={0} className="text-ink-2 overflow-x-auto px-3 py-2.5 font-mono text-[13px]">
                {q}
              </pre>
            </div>
          ))}
        </details>
      )}
      <div className="border-rule/60 flex items-center justify-between gap-2 border-t pt-2">
        <span className="text-muted text-xs">Đánh giá độ chính xác của câu trả lời:</span>
        <div className="flex gap-1">
          <Button
            size="sm"
            variant="ghost"
            aria-label="Hữu ích"
            aria-pressed={message.feedback === 1}
            onClick={() => vote(1)}
          >
            <ThumbsUp aria-hidden className={cn('size-4', message.feedback === 1 && 'text-accent')} />
          </Button>
          <Button
            size="sm"
            variant="ghost"
            aria-label="Không hữu ích"
            aria-pressed={message.feedback === -1}
            onClick={() => vote(-1)}
          >
            <ThumbsDown aria-hidden className={cn('size-4', message.feedback === -1 && 'text-danger')} />
          </Button>
        </div>
      </div>
    </article>
  );
}
