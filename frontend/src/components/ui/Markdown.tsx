import ReactMarkdown, { type Components } from 'react-markdown';
import { cn } from '@/lib/cn';

// Ảnh trong Markdown tự tải từ URL lạ: dữ liệu bị cài prompt injection có thể khiến LLM chèn ảnh để rò dữ liệu.
const components: Components = {
  a: ({ href, children }) => (
    <a href={href} target="_blank" rel="noopener noreferrer">
      {children}
    </a>
  ),
};

// Không có plugin typography: định dạng tối thiểu cho Markdown của agent (tiêu đề, danh sách, bảng).
// taste-skill-ignore: font-mono chỉ áp cho <code> (mã thật)
const markdownClass =
  'text-ink max-w-[72ch] space-y-3 text-base leading-relaxed [&_h2]:font-display [&_h2]:text-lg [&_h2]:pt-2 [&_h1]:font-semibold [&_h2]:font-semibold [&_h3]:font-semibold [&_ol]:list-decimal [&_ol]:pl-5 [&_ul]:list-disc [&_ul]:pl-5 [&_table]:text-left [&_td]:pr-4 [&_th]:pr-4 [&_code]:font-mono';

/** Markdown do AI Agent viết: không render HTML thô, không tải ảnh, link mở tab mới. */
export function Markdown({ children, className }: { children: string; className?: string }) {
  return (
    <div className={cn(markdownClass, className)}>
      <ReactMarkdown disallowedElements={['img']} unwrapDisallowed components={components}>
        {children}
      </ReactMarkdown>
    </div>
  );
}
