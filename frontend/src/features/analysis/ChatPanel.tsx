import { ThumbsDown, ThumbsUp } from 'lucide-react';
import { useState, type FormEvent, type KeyboardEvent } from 'react';
import Markdown, { type Components } from 'react-markdown';
import { Button } from '@/components/ui/Button';
import { inputClass } from '@/components/ui/Input';
import { Spinner } from '@/components/ui/Spinner';
import { cn } from '@/lib/cn';
import { AgentChart } from './AgentChart';
import { useFeedback, useMessages } from './api';
import type { AnalysisMessage } from './types';
import { useChat } from './useChat';

const MAX_QUESTION = 2000;

// Ảnh trong Markdown tự tải từ URL lạ: dữ liệu bị cài prompt injection có thể khiến LLM chèn ảnh để rò dữ liệu.
const markdownComponents: Components = {
  a: ({ href, children }) => (
    <a href={href} target="_blank" rel="noopener noreferrer">
      {children}
    </a>
  ),
};

// Không có plugin typography: định dạng tối thiểu cho Markdown của agent (tiêu đề, danh sách, bảng).
const markdownClass =
  'text-ink space-y-2 text-sm leading-relaxed [&_h1]:font-semibold [&_h2]:font-semibold [&_h3]:font-semibold [&_ol]:list-decimal [&_ol]:pl-5 [&_ul]:list-disc [&_ul]:pl-5 [&_table]:text-left [&_td]:pr-4 [&_th]:pr-4 [&_code]:font-mono';

export function ChatPanel({ sessionId }: { sessionId: string }) {
  const messages = useMessages(sessionId);
  const chat = useChat(sessionId);
  const [question, setQuestion] = useState('');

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

  const list = messages.data ?? [];

  return (
    <section className="rounded-panel border-rule bg-paper-2 flex min-h-[60vh] flex-col border">
      <ol className="flex-1 space-y-4 overflow-y-auto px-5 py-5" aria-live="polite">
        {messages.isPending && <Spinner />}
        {messages.isError && (
          <p role="alert" className="text-danger text-sm">
            Không tải được tin nhắn.
          </p>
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

      <form onSubmit={submit} className="border-rule space-y-2 border-t px-5 py-4">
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
        <div className="flex justify-end gap-2">
          {chat.busy && (
            <Button variant="secondary" onClick={chat.cancel}>
              Huỷ
            </Button>
          )}
          <Button type="submit" disabled={chat.busy || !question.trim()}>
            Gửi
          </Button>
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
      <div className={markdownClass}>
        <Markdown disallowedElements={['img']} unwrapDisallowed components={markdownComponents}>
          {message.content}
        </Markdown>
      </div>
      {(message.artifacts?.charts ?? []).map((c, k) => (
        <AgentChart key={k} spec={c} />
      ))}
      {sql.length > 0 && (
        <details>
          <summary className="text-muted cursor-pointer text-sm">Xem SQL</summary>
          {sql.map((q, k) => (
            <pre key={k} className="bg-paper-3 text-ink-2 mt-2 overflow-x-auto rounded p-3 font-mono text-xs">
              {q}
            </pre>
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
