import { Toaster } from 'sonner';
import { useTheme } from '@/lib/theme';

/** Toast của sonner, đổi màu theo token và theo giao diện sáng/tối. */
export function AppToaster() {
  const { theme } = useTheme();
  return (
    <Toaster
      theme={theme}
      position="top-right"
      toastOptions={{
        classNames: {
          toast: 'rounded-panel! border-rule! bg-paper-2! text-ink! font-sans! shadow-overlay!',
          description: 'text-muted!',
          success: '[&_[data-icon]]:text-success!',
          error: 'border-danger/30! [&_[data-icon]]:text-danger!',
        },
      }}
    />
  );
}
