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
    <div className="rounded-panel bg-paper-3/60 my-3 overflow-x-auto">
      <table className="min-w-full text-left text-sm">{children}</table>
    </div>
  ),
};

// Không có plugin typography: định dạng tối thiểu cho Markdown của agent (tiêu đề, danh sách, bảng).
// taste-skill-ignore: font-mono chỉ áp cho <code> (mã thật), border-b chỉ áp cho bảng thật
const markdownClass =
  'text-ink max-w-[72ch] space-y-3 text-base leading-relaxed [&_h2]:font-display [&_h2]:text-lg [&_h2]:pt-2 [&_h1]:font-semibold [&_h2]:font-semibold [&_h3]:font-semibold [&_ol]:list-decimal [&_ol]:pl-5 [&_ul]:list-disc [&_ul]:pl-5 [&_table]:text-left [&_th]:border-rule-2 [&_th]:text-label [&_th]:text-muted [&_th]:border-b [&_th]:px-3 [&_th]:py-2 [&_th]:font-medium [&_th]:whitespace-nowrap [&_td]:border-rule [&_td]:border-b [&_td]:px-3 [&_td]:py-2 [&_td]:align-top [&_tbody_tr:last-child_td]:border-b-0 [&_code]:font-mono [&_code]:text-[13px]';

/** Markdown do AI Agent viết: không render HTML thô, không tải ảnh, link mở tab mới, bảng tự cuộn ngang. */
export function Markdown({ children, className }: { children: string; className?: string }) {
  return (
    <div className={cn(markdownClass, className)}>
      <ReactMarkdown disallowedElements={['img']} unwrapDisallowed components={components}>
        {children}
      </ReactMarkdown>
    </div>
  );
}
