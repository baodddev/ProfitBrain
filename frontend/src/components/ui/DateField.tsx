import { CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react';
import { useRef, useState, type ComponentProps, type KeyboardEvent, type RefObject } from 'react';
import { cn } from '@/lib/cn';
import { Button } from './Button';
import { Dialog } from './Dialog';
import { Input } from './Input';
import { Select } from './Select';

type DateFieldProps = Omit<
  ComponentProps<'input'>,
  'type' | 'ref' | 'value' | 'defaultValue' | 'onChange' | 'min' | 'max'
> & {
  type?: 'date' | 'month';
  pickerLabel: string;
  value: string;
  min?: string;
  max?: string;
  onValueChange: (value: string) => void;
};

const weekdays = ['Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy', 'Chủ nhật'];
const dayLabel = new Intl.DateTimeFormat('vi-VN', { dateStyle: 'full', timeZone: 'UTC' });
function toIso(date: Date) {
  if (date.getUTCFullYear() < 1) return '0001-01-01';
  if (date.getUTCFullYear() > 9999) return '9999-12-31';
  return date.toISOString().slice(0, 10);
}

function makeDate(year: number, month: number, day = 1) {
  const date = new Date(0);
  date.setUTCFullYear(year, month, day);
  return date;
}

export function DateField({
  type = 'date',
  pickerLabel,
  className,
  disabled,
  value,
  onValueChange,
  min,
  max,
  ...props
}: DateFieldProps) {
  const [open, setOpen] = useState(false);
  const initialFocus = useRef<HTMLButtonElement>(null);
  return (
    <>
      <span className="relative block min-w-0">
        <Input
          type={type}
          disabled={disabled}
          value={value}
          min={min}
          max={max}
          onChange={(event) => onValueChange(event.target.value)}
          className={cn('date-field-input min-w-0 pe-11 font-medium', className)}
          {...props}
        />
        <button
          type="button"
          disabled={disabled}
          aria-label={pickerLabel}
          aria-haspopup="dialog"
          aria-expanded={open}
          className="border-rule text-accent-strong hover:bg-accent-wash focus-visible:outline-focus absolute inset-y-1 end-1 grid w-9 place-items-center rounded-md border-l focus-visible:outline-2 disabled:opacity-40"
          onClick={(event) => {
            event.currentTarget.focus();
            setOpen(true);
          }}
        >
          <CalendarDays aria-hidden className="size-[18px]" />
        </button>
      </span>
      <Dialog open={open} onOpenChange={setOpen} title={pickerLabel} initialFocus={initialFocus}>
        <Calendar
          type={type}
          value={value}
          min={min}
          max={max}
          initialFocus={initialFocus}
          onChoose={(next) => {
            onValueChange(next);
            setOpen(false);
          }}
        />
      </Dialog>
    </>
  );
}

function Calendar({
  type,
  value,
  min,
  max,
  onChoose,
  initialFocus,
}: Pick<DateFieldProps, 'value' | 'min' | 'max'> & {
  type: 'date' | 'month';
  onChoose: (value: string) => void;
  initialFocus: RefObject<HTMLButtonElement | null>;
}) {
  const [today] = useState(() => {
    const now = new Date();
    return toIso(makeDate(now.getFullYear(), now.getMonth(), now.getDate()));
  });
  const monthOnly = type === 'month';
  const format = monthOnly ? /^\d{4}-(0[1-9]|1[0-2])$/ : /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
  const lower = min && format.test(min) && (!max || min <= max) ? min : monthOnly ? '0001-01' : '0001-01-01';
  const upper = max && format.test(max) ? max : monthOnly ? '9999-12' : '9999-12-31';
  const clamp = (iso: string) => (iso < lower ? lower : iso > upper ? upper : iso);
  const [active, setActive] = useState(() =>
    clamp(format.test(value) ? value : today.slice(0, monthOnly ? 7 : 10)),
  );
  const [year, month, day = 1] = active.split('-').map(Number);
  const minimumYear = Math.max(Number(lower.slice(0, 4)), year - 50);
  const maximumYear = Math.min(Number(upper.slice(0, 4)), year + 50);
  const monthOptions = Array.from({ length: 12 }, (_, i) => i + 1);
  const dayCount = makeDate(year, month, 0).getUTCDate();
  const offset = (makeDate(year, month - 1).getUTCDay() + 6) % 7;

  const monthKey = (nextYear: number, nextMonth: number) =>
    toIso(makeDate(nextYear, nextMonth - 1)).slice(0, 7);
  const shift = (nextYear: number, nextMonth: number) => {
    const last = makeDate(nextYear, nextMonth, 0).getUTCDate();
    return clamp(toIso(makeDate(nextYear, nextMonth - 1, Math.min(day, last))).slice(0, monthOnly ? 7 : 10));
  };

  function dayNavigation(event: KeyboardEvent<HTMLButtonElement>) {
    const weekday = (makeDate(year, month - 1, day).getUTCDay() + 6) % 7;
    const distances: Record<string, number | undefined> = {
      ArrowLeft: -1,
      ArrowRight: 1,
      ArrowUp: -7,
      ArrowDown: 7,
      Home: -weekday,
      End: 6 - weekday,
    };
    const distance = distances[event.key];
    if (distance !== undefined) {
      event.preventDefault();
      setActive(clamp(toIso(makeDate(year, month - 1, day + distance))));
    } else if (event.key === 'PageUp' || event.key === 'PageDown') {
      event.preventDefault();
      const step = event.key === 'PageUp' ? -1 : 1;
      setActive(event.shiftKey ? shift(year + step, month) : shift(year, month + step));
    } else {
      return;
    }
    requestAnimationFrame(() => initialFocus.current?.focus());
  }

  const cellClass = (selected: boolean) =>
    cn(
      'rounded-control focus-visible:outline-focus grid min-h-10 w-full place-items-center text-sm font-semibold focus-visible:outline-2 disabled:opacity-35',
      selected ? 'bg-accent text-accent-ink' : 'text-ink hover:bg-accent-wash',
    );

  return (
    <div className="space-y-4">
      <div
        className={cn(
          'grid gap-1.5',
          monthOnly
            ? 'grid-cols-[auto_minmax(0,1fr)_auto]'
            : 'grid-cols-[auto_minmax(0,1.35fr)_minmax(0,1fr)_auto]',
        )}
      >
        <Button
          variant="secondary"
          aria-label={monthOnly ? 'Năm trước' : 'Tháng trước'}
          className="w-9 px-0"
          disabled={monthOnly ? year <= Number(lower.slice(0, 4)) : active.slice(0, 7) <= lower.slice(0, 7)}
          onClick={() => setActive(monthOnly ? shift(year - 1, month) : shift(year, month - 1))}
        >
          <ChevronLeft aria-hidden className="size-4" />
        </Button>
        {!monthOnly && (
          <Select
            aria-label="Tháng trên lịch"
            className="px-2 pr-1"
            value={month}
            onChange={(event) => setActive(shift(year, Number(event.target.value)))}
          >
            {monthOptions.map((m) => (
              <option
                key={m}
                value={m}
                disabled={monthKey(year, m) < lower.slice(0, 7) || monthKey(year, m) > upper.slice(0, 7)}
              >
                Tháng {m}
              </option>
            ))}
          </Select>
        )}
        <Select
          aria-label="Năm trên lịch"
          className={monthOnly ? 'text-center font-semibold' : 'px-2 pr-1'}
          value={year}
          onChange={(event) => setActive(shift(Number(event.target.value), month))}
        >
          {Array.from({ length: maximumYear - minimumYear + 1 }, (_, i) => minimumYear + i).map((y) => (
            <option key={y} value={y}>
              {y}
            </option>
          ))}
        </Select>
        <Button
          variant="secondary"
          aria-label={monthOnly ? 'Năm sau' : 'Tháng sau'}
          className="w-9 px-0"
          disabled={monthOnly ? year >= Number(upper.slice(0, 4)) : active.slice(0, 7) >= upper.slice(0, 7)}
          onClick={() => setActive(monthOnly ? shift(year + 1, month) : shift(year, month + 1))}
        >
          <ChevronRight aria-hidden className="size-4" />
        </Button>
      </div>
      {monthOnly ? (
        <div className="grid grid-cols-3 gap-2">
          {monthOptions.map((m) => {
            const iso = monthKey(year, m);
            return (
              <button
                key={m}
                ref={m === month ? initialFocus : undefined}
                type="button"
                disabled={iso < lower || iso > upper}
                aria-pressed={iso === value}
                className={cellClass(iso === value)}
                onClick={() => onChoose(iso)}
              >
                Tháng {m}
              </button>
            );
          })}
        </div>
      ) : (
        <table
          role="grid"
          aria-label={`Lịch tháng ${month} năm ${year}`}
          className="w-full table-fixed border-separate border-spacing-y-0.5"
        >
          <thead>
            <tr>
              {weekdays.map((label, index) => (
                <th
                  key={label}
                  scope="col"
                  aria-label={label}
                  className="text-muted text-caption pb-2 font-semibold"
                >
                  {index === 6 ? 'CN' : `T${index + 2}`}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {Array.from({ length: Math.ceil((offset + dayCount) / 7) }, (_, week) => (
              <tr key={week}>
                {weekdays.map((_, column) => {
                  const date = week * 7 + column - offset + 1;
                  if (date < 1 || date > dayCount) return <td key={column} />;
                  const dateObject = makeDate(year, month - 1, date);
                  const iso = toIso(dateObject);
                  return (
                    <td key={column} aria-selected={iso === value} className="px-0.5">
                      <button
                        type="button"
                        ref={iso === active ? initialFocus : undefined}
                        tabIndex={iso === active ? 0 : -1}
                        aria-label={dayLabel.format(dateObject)}
                        aria-current={iso === today ? 'date' : undefined}
                        disabled={iso < lower || iso > upper}
                        className={cellClass(iso === value)}
                        onKeyDown={dayNavigation}
                        onClick={() => onChoose(iso)}
                      >
                        {date}
                      </button>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
