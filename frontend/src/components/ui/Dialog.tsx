import * as RadixDialog from '@radix-ui/react-dialog';
import { X } from 'lucide-react';
import { useRef, type ReactNode, type RefObject } from 'react';
import { cn } from '@/lib/cn';

interface DialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  size?: 'md' | 'lg';
  children: ReactNode;
  footer?: ReactNode;
  initialFocus?: RefObject<HTMLElement | null>;
}

export function Dialog({
  open,
  onOpenChange,
  title,
  description,
  size = 'md',
  children,
  footer,
  initialFocus,
}: DialogProps) {
  // Không dùng RadixDialog.Trigger (mở bằng state) nên Radix không biết trả focus về đâu khi đóng: tự nhớ.
  const opener = useRef<HTMLElement | null>(null);
  return (
    <RadixDialog.Root open={open} onOpenChange={onOpenChange}>
      <RadixDialog.Portal>
        <RadixDialog.Overlay className="bg-scrim data-[state=open]:animate-fade-in fixed inset-0 z-40" />
        <RadixDialog.Content
          {...(description ? {} : { 'aria-describedby': undefined })}
          onOpenAutoFocus={(event) => {
            opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
            if (initialFocus?.current) {
              event.preventDefault();
              initialFocus.current.focus();
            }
          }}
          onCloseAutoFocus={(e) => {
            e.preventDefault();
            opener.current?.focus();
          }}
          className={cn(
            'rounded-panel border-rule bg-paper-2 shadow-overlay data-[state=open]:animate-dialog-in fixed top-1/2 left-1/2 z-50 flex max-h-[90dvh] w-[calc(100vw-2rem)] -translate-x-1/2 -translate-y-1/2 flex-col border focus:outline-none motion-reduce:data-[state=open]:animate-none',
            size === 'lg' ? 'max-w-3xl' : 'max-w-md',
          )}
        >
          <div className="border-rule/70 flex items-start justify-between gap-4 border-b px-6 py-4">
            <div className="min-w-0">
              <RadixDialog.Title className="text-ink text-section font-bold">{title}</RadixDialog.Title>
              {description && (
                <RadixDialog.Description className="text-muted mt-1 text-sm">
                  {description}
                </RadixDialog.Description>
              )}
            </div>
            <RadixDialog.Close
              className="rounded-control text-muted hover:bg-paper-3 hover:text-ink focus-visible:outline-focus -mr-1 p-1.5 transition-colors duration-150 focus-visible:outline-2"
              aria-label="Đóng"
            >
              <X className="size-4" />
            </RadixDialog.Close>
          </div>
          <div className="min-h-0 overflow-y-auto px-6 py-5">{children}</div>
          {footer && (
            <div className="border-rule/70 bg-paper-3/65 rounded-b-panel flex flex-wrap justify-end gap-2 border-t px-6 py-3.5">
              {footer}
            </div>
          )}
        </RadixDialog.Content>
      </RadixDialog.Portal>
    </RadixDialog.Root>
  );
}
