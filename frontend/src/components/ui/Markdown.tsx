import ReactMarkdown, { type Components } from 'react-markdown';
import { cn } from '@/lib/cn';

// Ảnh trong Markdown tự tải từ URL lạ: dữ liệu bị cài prompt injection có thể khiến LLM chèn ảnh để rò dữ liệu.
// Bảng trong Markdown được bọc khung cuộn ngang để không gây tràn trang trên màn hình hẹp.
const components: Components = {
  a: ({ href, children }) => (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="text-accent hover:text-accent-strong underline-offset-4 hover:underline"
    >
      {children}
    </a>
  ),
  table: ({ children }) => (
    <div
      tabIndex={0}
      className="rounded-panel border-rule/80 bg-paper-3/50 focus-visible:outline-focus my-3 overflow-x-auto border focus-visible:outline-2"
    >
      <table className="min-w-full text-left text-sm">{children}</table>
    </div>
  ),
};

const inlineComponents: Components = {
  ...components,
  p: ({ children }) => <>{children}</>,
};

type GfmSegment =
  | { type: 'markdown'; content: string }
  | {
      type: 'table';
      headers: string[];
      alignments: ('left' | 'right' | 'center')[];
      rows: string[][];
    };

const DELIMITER_CELL_RE = /^:?-{3,}:?$/;

function splitPipeRow(line: string): string[] {
  const trimmed = line.trim().replace(/^\|/, '').replace(/\|$/, '');
  return trimmed.split('|').map((cell) => cell.trim());
}

function isTableDelimiterLine(line: string, expectedCols: number): boolean {
  if (!line.includes('|') || !line.includes('-')) return false;
  const cells = splitPipeRow(line);
  if (cells.length === 0 || cells.length !== expectedCols) return false;
  return cells.every((c) => DELIMITER_CELL_RE.test(c));
}

function parseAlignments(line: string): ('left' | 'right' | 'center')[] {
  return splitPipeRow(line).map((c) => {
    if (c.startsWith(':') && c.endsWith(':')) return 'center';
    if (c.endsWith(':')) return 'right';
    return 'left';
  });
}

/**
 * Tách các khối bảng GFM (`| Cột 1 | Cột 2 |\n| --- | --- |`) ra khỏi văn bản Markdown
 * để render thành bảng HTML thực sự mà không cần phụ thuộc plugin ngoài.
 */
function splitGfmTables(source: string): GfmSegment[] {
  const lines = source.split(/\r?\n/);
  const segments: GfmSegment[] = [];
  let mdBuffer: string[] = [];
  let inCodeFence = false;
  let i = 0;

  const flushMd = () => {
    if (mdBuffer.length > 0) {
      const content = mdBuffer.join('\n').trim();
      if (content) segments.push({ type: 'markdown', content });
      mdBuffer = [];
    }
  };

  while (i < lines.length) {
    const line = lines[i] ?? '';
    if (/^\s*```/.test(line)) {
      inCodeFence = !inCodeFence;
      mdBuffer.push(line);
      i++;
      continue;
    }

    if (!inCodeFence && line.includes('|') && i + 1 < lines.length) {
      const headers = splitPipeRow(line);
      const nextLine = lines[i + 1] ?? '';
      if (headers.length >= 2 && isTableDelimiterLine(nextLine, headers.length)) {
        flushMd();
        const alignments = parseAlignments(nextLine);
        const rows: string[][] = [];
        i += 2;
        while (i < lines.length) {
          const rowLine = lines[i] ?? '';
          if (!rowLine.trim() || !rowLine.includes('|') || /^\s*```/.test(rowLine)) break;
          const cells = splitPipeRow(rowLine);
          rows.push(headers.map((_, colIdx) => cells[colIdx] ?? ''));
          i++;
        }
        segments.push({ type: 'table', headers, alignments, rows });
        continue;
      }
    }

    mdBuffer.push(line);
    i++;
  }

  flushMd();
  return segments;
}

// Không có plugin typography: định dạng tối thiểu cho Markdown của agent (tiêu đề, danh sách, bảng).
// taste-skill-ignore: font-mono chỉ áp cho <code> (mã thật), border-b chỉ áp cho bảng thật
const markdownClass =
  'text-ink max-w-[72ch] space-y-3 text-base leading-relaxed [&_h2]:font-display [&_h2]:text-lg [&_h2]:pt-2 [&_h1]:font-semibold [&_h2]:font-semibold [&_h3]:font-semibold [&_ol]:list-decimal [&_ol]:pl-5 [&_ul]:list-disc [&_ul]:pl-5 [&_table]:text-left [&_th]:border-rule-2 [&_th]:text-label [&_th]:text-muted [&_th]:border-b [&_th]:px-3.5 [&_th]:py-2.5 [&_th]:font-semibold [&_th]:whitespace-nowrap [&_td]:border-rule [&_td]:border-b [&_td]:px-3.5 [&_td]:py-2.5 [&_td]:align-top [&_tbody_tr:last-child_td]:border-b-0 [&_code]:font-mono [&_code]:text-[13px]';

/** Markdown do AI Agent viết: không render HTML thô, không tải ảnh, link mở tab mới, bảng GFM tự cuộn ngang. */
export function Markdown({ children, className }: { children: string; className?: string }) {
  const segments = splitGfmTables(children);

  return (
    <div className={cn(markdownClass, className)}>
      {segments.map((seg, idx) =>
        seg.type === 'markdown' ? (
          <ReactMarkdown key={idx} disallowedElements={['img']} unwrapDisallowed components={components}>
            {seg.content}
          </ReactMarkdown>
        ) : (
          <div
            key={idx}
            tabIndex={0}
            className="rounded-panel border-rule/80 bg-paper-3/45 focus-visible:outline-focus my-3 overflow-x-auto border focus-visible:outline-2"
          >
            <table className="min-w-full text-left text-sm">
              <thead className="bg-paper-3/70">
                <tr>
                  {seg.headers.map((header, colIdx) => (
                    <th
                      key={colIdx}
                      scope="col"
                      className={cn(
                        seg.alignments[colIdx] === 'right' && 'text-right',
                        seg.alignments[colIdx] === 'center' && 'text-center',
                      )}
                    >
                      <ReactMarkdown
                        disallowedElements={['img']}
                        unwrapDisallowed
                        components={inlineComponents}
                      >
                        {header}
                      </ReactMarkdown>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-rule divide-y">
                {seg.rows.map((row, rowIdx) => (
                  <tr key={rowIdx} className="hover:bg-paper-3/40 transition-colors">
                    {row.map((cell, colIdx) => (
                      <td
                        key={colIdx}
                        className={cn(
                          seg.alignments[colIdx] === 'right' && 'text-right',
                          seg.alignments[colIdx] === 'center' && 'text-center',
                        )}
                      >
                        <ReactMarkdown
                          disallowedElements={['img']}
                          unwrapDisallowed
                          components={inlineComponents}
                        >
                          {cell}
                        </ReactMarkdown>
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ),
      )}
    </div>
  );
}
