import { useSyncExternalStore } from 'react';

export type Theme = 'light' | 'dark';

/** Khóa localStorage; script chặn nháy màu trong `index.html` đọc đúng khóa này. */
export const THEME_STORAGE_KEY = 'pb-theme';

const DARK_QUERY = '(prefers-color-scheme: dark)';
const listeners = new Set<() => void>();

function readStored(): Theme | null {
  try {
    const value = localStorage.getItem(THEME_STORAGE_KEY);
    return value === 'light' || value === 'dark' ? value : null;
  } catch {
    // Chế độ ẩn danh hoặc bị chặn storage: coi như chưa chọn
    return null;
  }
}

function systemTheme(): Theme {
  return typeof window.matchMedia === 'function' && window.matchMedia(DARK_QUERY).matches ? 'dark' : 'light';
}

function apply(theme: Theme) {
  document.documentElement.dataset.theme = theme;
  listeners.forEach((l) => l());
}

export function getTheme(): Theme {
  const current = document.documentElement.dataset.theme;
  if (current === 'light' || current === 'dark') return current;
  return readStored() ?? systemTheme();
}

/** Người dùng chọn giao diện: lưu lại và từ đó không theo hệ điều hành nữa. */
export function setTheme(theme: Theme) {
  try {
    localStorage.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    // Không lưu được thì vẫn đổi giao diện cho phiên hiện tại
  }
  apply(theme);
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  // Chưa chọn thủ công thì đi theo thay đổi sáng/tối của hệ điều hành
  const media = typeof window.matchMedia === 'function' ? window.matchMedia(DARK_QUERY) : null;
  const onSystemChange = () => {
    if (readStored() === null) apply(systemTheme());
  };
  media?.addEventListener('change', onSystemChange);
  return () => {
    listeners.delete(listener);
    media?.removeEventListener('change', onSystemChange);
  };
}

export function useTheme() {
  const theme = useSyncExternalStore(subscribe, getTheme, () => 'light' as Theme);
  return { theme, setTheme, toggle: () => setTheme(theme === 'dark' ? 'light' : 'dark') };
}
