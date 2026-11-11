import { AlertTriangle, type LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';
import { Spinner } from './Spinner';
import { Wordmark } from './Wordmark';

const AUTH_STEPS = ['Kết nối', 'Xác thực', 'Vào ứng dụng'] as const;

function SystemFrame({ children, auth }: { children: ReactNode; auth?: boolean }) {
  return (
    <div
      className={cn(
        'system-view bg-paper text-ink grid min-h-dvh items-center px-4 py-8 sm:px-7',
        auth && 'auth-view',
      )}
    >
      <div
        className={cn(
          'border-rule bg-paper-2 mx-auto grid w-full overflow-hidden rounded-3xl border',
          auth ? 'shadow-overlay max-w-6xl md:grid-cols-[1.08fr_1fr]' : 'max-w-4xl lg:grid-cols-[0.9fr_1fr]',
        )}
      >
        <div
          className={cn(
            'spotlight-surface flex min-h-20 px-6 py-5 sm:px-8',
            auth
              ? 'auth-frame-visual flex-col items-start justify-center gap-7 md:min-h-[30rem] md:justify-start md:p-10 lg:p-12'
              : 'items-center lg:min-h-96 lg:items-start lg:p-9',
          )}
        >
          <Wordmark className="text-spotlight-ink [&>span]:text-spotlight-ink [&>span]:bg-white/15" />
          {auth ? (
            <p className="text-title hidden max-w-[11ch] font-bold md:block">Hiểu kết quả bán hàng.</p>
          ) : (
            <div aria-hidden className="system-frame-graphic hidden lg:block" />
          )}
        </div>
        <div className={cn('flex flex-col justify-center px-6 py-8 sm:p-10', auth && 'md:px-12')}>
          {children}
        </div>
      </div>
    </div>
  );
}

export function FullPageSpinner({
  label,
  subtitle,
  activeStep = 1,
  auth,
}: {
  label: string;
  subtitle?: string;
  activeStep?: 1 | 2 | 3;
  auth?: boolean;
}) {
  return (
    <SystemFrame auth={auth}>
      <div role="status">
        <div className="flex items-start gap-4">
          <div className="bg-accent-wash border-accent/25 text-accent rounded-panel flex size-11 shrink-0 items-center justify-center border">
            <Spinner className="text-accent size-5" />
          </div>
          <div className="min-w-0 flex-1">
            <span className="font-display text-ink block text-xl font-semibold tracking-tight">{label}</span>
            <p className="text-muted mt-1.5 text-xs leading-relaxed">
              {subtitle ?? 'Vui lòng đợi trong khi ProfitBrain tải thông tin phiên làm việc.'}
            </p>
          </div>
        </div>

        <div className="border-rule/80 mt-6 border-t pt-4">
          <ol aria-hidden className="grid grid-cols-3 gap-2">
            {AUTH_STEPS.map((step, index) => {
              const stepNum = index + 1;
              const isDone = stepNum < activeStep;
              const isCurrent = stepNum === activeStep;
              return (
                <li key={step} className="flex flex-col gap-1.5">
                  <span
                    className={cn(
                      'h-1.5 w-full rounded-full transition-colors',
                      isDone || isCurrent ? 'bg-accent' : 'bg-rule',
                    )}
                  />
                  <span
                    className={cn('truncate text-[11px] font-medium', isCurrent ? 'text-ink' : 'text-muted')}
                  >
                    {stepNum}. {step}
                  </span>
                </li>
              );
            })}
          </ol>
        </div>
      </div>
    </SystemFrame>
  );
}

export function FullPageMessage({
  title,
  description,
  action,
  icon: Icon = AlertTriangle,
  eyebrow = 'Thông báo hệ thống',
  tone = 'danger',
  auth,
}: {
  title: string;
  description?: ReactNode;
  action?: ReactNode;
  icon?: LucideIcon;
  eyebrow?: string;
  tone?: 'danger' | 'warning' | 'accent';
  auth?: boolean;
}) {
  const toneClasses =
    tone === 'danger'
      ? 'bg-danger-wash text-danger border-danger/25'
      : tone === 'warning'
        ? 'bg-warning-wash text-warning border-warning/25'
        : 'bg-accent-wash text-accent border-accent/25';

  return (
    <SystemFrame auth={auth}>
      <div className="flex items-start gap-4">
        <div
          className={cn(
            'rounded-panel flex size-11 shrink-0 items-center justify-center border',
            toneClasses,
          )}
        >
          <Icon aria-hidden className="size-5" strokeWidth={1.9} />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-muted text-[11px] font-semibold tracking-wider uppercase">{eyebrow}</p>
          <h1 className="font-display text-ink mt-1 text-2xl leading-tight font-semibold tracking-tight">
            {title}
          </h1>
        </div>
      </div>

      {description && (
        <div className="text-ink-2 border-rule/70 bg-paper/60 rounded-control mt-4 border px-3.5 py-3 text-sm leading-relaxed">
          {description}
        </div>
      )}

      {action && <div className="mt-6 flex flex-wrap items-center gap-3">{action}</div>}
    </SystemFrame>
  );
}
