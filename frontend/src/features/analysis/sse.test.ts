import { describe, expect, it } from 'vitest';
import { readSse } from './sse';

const enc = new TextEncoder();

function streamOf(...chunks: Uint8Array[]) {
  return new ReadableStream<Uint8Array>({
    start(c) {
      chunks.forEach((x) => c.enqueue(x));
      c.close();
    },
  });
}

async function collect(stream: ReadableStream<Uint8Array>) {
  const out: { event: string; data: string }[] = [];
  for await (const e of readSse(stream)) out.push(e);
  return out;
}

describe('readSse', () => {
  it('split across chunks', async () => {
    const events = await collect(
      streamOf(
        enc.encode('event: token\ndata: {"text":"Xin "}\n\nevent: done\nda'),
        enc.encode('ta: {"answer":"chào"}\n\n'),
      ),
    );
    expect(events).toEqual([
      { event: 'token', data: '{"text":"Xin "}' },
      { event: 'done', data: '{"answer":"chào"}' },
    ]);
  });

  it('utf8 split inside a character', async () => {
    const bytes = enc.encode('event: token\ndata: {"text":"Miền"}\n\n');
    const split = bytes.indexOf(enc.encode('ề')[0]) + 1;
    const events = await collect(streamOf(bytes.slice(0, split), bytes.slice(split)));
    expect(events).toEqual([{ event: 'token', data: '{"text":"Miền"}' }]);
  });

  it('comments and multi-line data', async () => {
    expect(await collect(streamOf(enc.encode(': ping\nevent: x\ndata: a\ndata: b\n\n')))).toEqual([
      { event: 'x', data: 'a\nb' },
    ]);
    expect(await collect(streamOf(enc.encode('data: z\n\n')))).toEqual([{ event: 'message', data: 'z' }]);
  });
});
