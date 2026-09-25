import { Moon, Sun } from 'lucide-react';
import { cn } from '@/lib/cn';
import { useTheme } from '@/lib/theme';

/** Nút chuyển giao diện sáng/tối. Biểu tượng là giao diện sẽ chuyển sang. */
export function ThemeToggle({ className }: { className?: string }) {
  const { theme, toggle } = useTheme();
  const isDark = theme === 'dark';
  const Icon = isDark ? Sun : Moon;
  return (
    <button
      type="button"
      onClick={toggle}
      aria-label={isDark ? 'Chuyển sang giao diện sáng' : 'Chuyển sang giao diện tối'}
      className={cn(
        'rounded-control text-ink-2 hover:bg-paper-3 hover:text-ink focus-visible:outline-focus grid size-8 shrink-0 place-items-center transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 active:translate-y-px',
        className,
      )}
    >
      <Icon aria-hidden className="size-4" />
    </button>
  );
}
