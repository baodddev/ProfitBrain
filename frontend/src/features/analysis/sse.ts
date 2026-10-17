export interface SseEvent {
  event: string;
  data: string;
}

/** Đọc text/event-stream (trường event và data), cùng quy tắc với `SseReader` của backend. */
export async function* readSse(
  body: ReadableStream<Uint8Array>,
  signal?: AbortSignal,
): AsyncGenerator<SseEvent> {
  const reader = body.getReader();
  // Không phải môi trường nào cũng tự huỷ body khi fetch bị abort sau lúc đã nhận header.
  signal?.addEventListener('abort', () => void reader.cancel().catch(() => {}), { once: true });
  const decoder = new TextDecoder();
  let buffer = '';
  let name: string | null = null;
  let data: string[] = [];

  const line = (raw: string): SseEvent | null => {
    const text = raw.endsWith('\r') ? raw.slice(0, -1) : raw;
    if (text === '') {
      const done = data.length ? { event: name ?? 'message', data: data.join('\n') } : null;
      name = null;
      data = [];
      return done;
    }
    if (text.startsWith(':')) return null;
    const colon = text.indexOf(':');
    const field = colon < 0 ? text : text.slice(0, colon);
    let value = colon < 0 ? '' : text.slice(colon + 1);
    if (value.startsWith(' ')) value = value.slice(1);
    if (field === 'event') name = value;
    else if (field === 'data') data.push(value);
    return null;
  };

  try {
    for (;;) {
      const { value, done } = await reader.read();
      buffer += done ? decoder.decode() : decoder.decode(value, { stream: true });
      let nl: number;
      while ((nl = buffer.indexOf('\n')) >= 0) {
        const e = line(buffer.slice(0, nl));
        buffer = buffer.slice(nl + 1);
        if (e) yield e;
      }
      if (done) return;
    }
  } finally {
    reader.releaseLock();
  }
}
