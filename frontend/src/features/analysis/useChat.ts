import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useRef, useState } from 'react';
import { apiStream } from '@/api/client';
import { errorMessage } from '@/api/errors';
import { analysisKeys } from './api';
import { readSse } from './sse';
import type { AgentChartSpec } from './types';

export interface LiveAnswer {
  text: string;
  step: string | null;
  charts: AgentChartSpec[];
}

const STEP_LABEL: Record<string, string> = {
  run_sql: 'Đang truy vấn dữ liệu…',
  make_chart: 'Đang vẽ biểu đồ…',
};

const isAbort = (e: unknown) => e instanceof DOMException && e.name === 'AbortError';

/**
 * Gửi câu hỏi và đọc SSE của `POST /analysis/sessions/{id}/messages`. Phần đang stream chỉ để xem tạm:
 * khi kết thúc (done/error/huỷ) tải lại tin nhắn đã lưu, vì `token` có thể gồm chữ viết trước lúc gọi tool (spec 5.1).
 */
export function useChat(sessionId: string) {
  const qc = useQueryClient();
  const [live, setLive] = useState<LiveAnswer | null>(null);
  const [error, setError] = useState<string | null>(null);
  const abort = useRef<AbortController | null>(null);

  const refresh = useCallback(
    () =>
      Promise.all([
        qc.invalidateQueries({ queryKey: analysisKeys.messages(sessionId) }),
        qc.invalidateQueries({ queryKey: analysisKeys.sessions }),
      ]),
    [qc, sessionId],
  );

  const send = useCallback(
    async (content: string) => {
      const controller = new AbortController();
      abort.current = controller;
      setError(null);
      setLive({ text: '', step: null, charts: [] });
      try {
        const res = await apiStream(`/analysis/sessions/${sessionId}/messages`, {
          method: 'POST',
          json: { content },
          signal: controller.signal,
        });
        void refresh(); // câu hỏi đã được lưu → hiện ngay
        for await (const e of readSse(res.body!, controller.signal)) {
          const data = JSON.parse(e.data);
          if (e.event === 'step') setLive((l) => l && { ...l, step: STEP_LABEL[data.tool] ?? 'Đang xử lý…' });
          else if (e.event === 'token') setLive((l) => l && { ...l, text: l.text + data.text });
          else if (e.event === 'chart') setLive((l) => l && { ...l, charts: [...l.charts, data] });
        }
      } catch (e) {
        if (!isAbort(e)) setError(errorMessage(e));
      } finally {
        abort.current = null;
        await refresh();
        setLive(null);
      }
    },
    [sessionId, refresh],
  );

  const cancel = useCallback(() => abort.current?.abort(), []);

  return { send, cancel, live, error, busy: live !== null };
}
