import { CalendarDays } from 'lucide-react';
import { useRef, type ComponentProps } from 'react';
import { cn } from '@/lib/cn';
import { Input } from './Input';

type DateFieldProps = Omit<ComponentProps<'input'>, 'type' | 'ref'> & {
  type?: 'date' | 'month';
  pickerLabel: string;
};

export function DateField({ type = 'date', pickerLabel, className, disabled, ...props }: DateFieldProps) {
  const input = useRef<HTMLInputElement>(null);
  const supportsPicker =
    typeof HTMLInputElement !== 'undefined' && 'showPicker' in HTMLInputElement.prototype;
  return (
    <span className="relative block min-w-0">
      <Input
        ref={input}
        type={type}
        disabled={disabled}
        className={cn('min-w-0', supportsPicker && 'date-field-input pe-10', className)}
        {...props}
      />
      {supportsPicker && (
        <button
          type="button"
          disabled={disabled}
          aria-label={pickerLabel}
          className="text-accent hover:bg-accent-wash focus-visible:outline-focus absolute inset-y-1 end-1 grid w-8 place-items-center rounded-md focus-visible:outline-2 disabled:opacity-40"
          onClick={() => {
            const field = input.current;
            if (!field) return;
            field.focus();
            try {
              field.showPicker();
            } catch {
              /* The native input stays editable by keyboard. */
            }
          }}
        >
          <CalendarDays aria-hidden className="size-4" />
        </button>
      )}
    </span>
  );
}
