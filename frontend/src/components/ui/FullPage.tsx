import { AlertTriangle, Lock, ShieldCheck, type LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';
import { Spinner } from './Spinner';
import { Wordmark } from './Wordmark';

const AUTH_STEPS = ['Khởi tạo phiên PKCE', 'Xác thực Identity', 'Đồng bộ không gian làm việc'] as const;

export function FullPageSpinner({
  label,
  subtitle,
  activeStep = 1,
}: {
  label: string;
  subtitle?: string;
  activeStep?: 1 | 2 | 3;
}) {
  return (
    <div
      role="status"
      className="bg-paper text-ink relative flex min-h-dvh flex-col items-center justify-center px-4 py-10"
    >
      <div className="w-full max-w-md">
        <div className="mb-5 flex items-center justify-between">
          <Wordmark />
          <span className="border-rule bg-paper-2 text-muted inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium">
            <Lock aria-hidden className="text-accent size-3" />
            OAuth 2.0 PKCE
          </span>
        </div>

        <div className="rounded-panel border-rule bg-paper-2 shadow-lift border p-6 sm:p-8">
          <div className="flex items-start gap-4">
            <div className="bg-accent-wash border-accent/25 text-accent rounded-panel flex size-11 shrink-0 items-center justify-center border">
              <Spinner className="text-accent size-5" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-accent text-[11px] font-semibold tracking-wider uppercase">
                Cổng xác thực bảo mật
              </p>
              <span className="font-display text-ink mt-1 block text-lg font-semibold tracking-tight">
                {label}
              </span>
              <p className="text-muted mt-1.5 text-xs leading-relaxed">
                {subtitle ??
                  'Hệ thống đang thiết lập phiên làm việc mã hóa đầu cuối với máy chủ định danh ProfitBrain.'}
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
                      className={cn(
                        'truncate text-[11px] font-medium',
                        isCurrent ? 'text-ink' : 'text-muted',
                      )}
                    >
                      {stepNum}. {step}
                    </span>
                  </li>
                );
              })}
            </ol>
          </div>
        </div>
      </div>
    </div>
  );
}

export function FullPageMessage({
  title,
  description,
  action,
  icon: Icon = AlertTriangle,
  eyebrow = 'Thông báo hệ thống',
  tone = 'danger',
  hint,
}: {
  title: string;
  description?: ReactNode;
  action?: ReactNode;
  icon?: LucideIcon;
  eyebrow?: string;
  tone?: 'danger' | 'warning' | 'accent';
  hint?: ReactNode;
}) {
  const toneClasses =
    tone === 'danger'
      ? 'bg-danger-wash text-danger border-danger/25'
      : tone === 'warning'
        ? 'bg-warning-wash text-warning border-warning/25'
        : 'bg-accent-wash text-accent border-accent/25';

  return (
    <div className="bg-paper text-ink flex min-h-dvh items-center justify-center px-4 py-10">
      <div className="w-full max-w-md">
        <div className="mb-5 flex items-center justify-between">
          <Wordmark />
          <span className="border-rule bg-paper-2 text-muted inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium">
            <ShieldCheck aria-hidden className="text-accent size-3.5" />
            Bảo mật phiên
          </span>
        </div>

        <div className="rounded-panel border-rule bg-paper-2 shadow-lift border p-6 sm:p-8">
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
              <h1 className="font-display text-ink mt-1 text-xl font-semibold tracking-tight">{title}</h1>
            </div>
          </div>

          {description && (
            <div className="text-ink-2 border-rule/70 bg-paper/60 rounded-control mt-4 border px-3.5 py-3 text-sm leading-relaxed">
              {description}
            </div>
          )}

          {hint && <div className="text-muted mt-3 text-xs leading-relaxed">{hint}</div>}

          {action && <div className="mt-6 flex flex-wrap items-center gap-3">{action}</div>}
        </div>
      </div>
    </div>
  );
}
