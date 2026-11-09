import { Sparkles, ThumbsDown, ThumbsUp } from 'lucide-react';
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
    <section className="rounded-panel bg-paper-2 flex min-h-[60vh] flex-col">
      <ol ref={listRef} className="flex-1 space-y-4 overflow-y-auto px-5 py-5" aria-live="polite">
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
              <div className="grid gap-2 sm:grid-cols-2">
                {PROMPT_STARTERS.map((starter) => (
                  <button
                    key={starter}
                    type="button"
                    disabled={chat.busy}
                    onClick={() => void chat.send(starter)}
                    className="rounded-control bg-paper-3 text-ink-2 hover:bg-accent-wash hover:text-ink focus-visible:outline-focus px-3.5 py-2.5 text-left text-sm transition-colors duration-150 focus-visible:outline-2"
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
                <p className="bg-paper-3 text-ink ml-auto w-fit max-w-[80%] rounded-lg px-3 py-2 text-sm whitespace-pre-wrap">
                  {m.content}
                </p>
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
            <article className="space-y-2">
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

      <form onSubmit={submit} className="bg-paper-3/50 space-y-2 px-5 py-4">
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
          className={cn(inputClass, 'h-auto resize-y py-2')}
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
      <article className="flex items-center gap-3">
        <p className="text-danger text-sm">Không trả lời được.</p>
        <Button size="sm" variant="secondary" disabled={busy} onClick={onRetry}>
          Thử lại
        </Button>
      </article>
    );
  if (message.status === 'Cancelled')
    return (
      <article>
        <p className="text-muted text-sm">Đã huỷ.</p>
      </article>
    );
  if (message.status === 'Streaming')
    return (
      <article>
        <p className="text-muted text-sm">Đang trả lời…</p>
      </article>
    );

  const sql = message.artifacts?.sql ?? [];
  const vote = (value: 1 | -1) => feedback.mutate({ messageId: message.id, value });
  return (
    <article className="space-y-2">
      <Markdown>{message.content}</Markdown>
      {(message.artifacts?.charts ?? []).map((c, k) => (
        <AgentChart key={k} spec={c} />
      ))}
      {sql.length > 0 && (
        <details>
          <summary className="text-muted cursor-pointer text-sm">Xem SQL</summary>
          {sql.map((q, k) => (
            <div key={k} className="bg-paper-3 rounded-control mt-2 overflow-hidden">
              <div className="flex items-center justify-between px-3 pt-1.5">
                <span className="text-muted text-label">SQL</span>
                <CopyButton text={q} label="Sao chép SQL" />
              </div>
              <pre className="text-ink-2 overflow-x-auto px-3 pb-3 font-mono text-[13px]">{q}</pre>
            </div>
          ))}
        </details>
      )}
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
    </article>
  );
}
