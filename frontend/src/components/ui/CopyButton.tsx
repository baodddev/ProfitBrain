import { Check, Copy } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { cn } from '@/lib/cn';
import { Button } from './Button';

interface CopyButtonProps {
  text: string;
  label?: string;
  copiedLabel?: string;
  ariaLabel?: string;
  className?: string;
}

/** Nút sao chép văn bản (vd. câu lệnh SQL) vào clipboard, phản hồi tức thì trong 2 giây. */
export function CopyButton({
  text,
  label = 'Sao chép',
  copiedLabel = 'Đã chép',
  ariaLabel,
  className,
}: CopyButtonProps) {
  const [copied, setCopied] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    },
    [],
  );

  const handleCopy = async () => {
    try {
      await navigator.clipboard?.writeText(text);
      setCopied(true);
      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => setCopied(false), 2000);
    } catch {
      // Trình duyệt không cấp quyền clipboard: bỏ qua êm.
    }
  };

  return (
    <Button
      variant="ghost"
      size="sm"
      aria-label={ariaLabel}
      onClick={() => void handleCopy()}
      className={cn('text-label h-7 px-2.5', className)}
    >
      {copied ? (
        <>
          <Check aria-hidden className="text-success size-3.5" />
          <span className="text-success">{copiedLabel}</span>
        </>
      ) : (
        <>
          <Copy aria-hidden className="size-3.5" />
          <span>{label}</span>
        </>
      )}
    </Button>
  );
}
