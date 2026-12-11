import { useCallback, useSyncExternalStore } from 'react';

export type Theme = 'light' | 'dark';

// Kept in sync with the boot script in index.html.
const STORAGE_KEY = 'teamusic_theme';
const THEME_COLOR = { light: '#F7F5F2', dark: '#141211' } as const;

// Each `useTheme` used to own its own state, so a toggle in the nav left every
// other reader (an embed's `theme` param) on the old value. One subscriber set
// fixes that: every hook re-renders from the class the boot script already set.
const listeners = new Set<() => void>();

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** The boot script has already resolved storage and the OS preference. */
function currentTheme(): Theme {
  return document.documentElement.classList.contains('dark') ? 'dark' : 'light';
}

function applyTheme(theme: Theme) {
  document.documentElement.classList.toggle('dark', theme === 'dark');
  document
    .querySelector('meta[name="theme-color"]')
    ?.setAttribute('content', THEME_COLOR[theme]);
  // Private mode can refuse writes; the class still changes for this visit.
  try {
    localStorage.setItem(STORAGE_KEY, theme);
  } catch {
    /* no-op */
  }
  for (const listener of listeners) listener();
}

export function useTheme() {
  const theme = useSyncExternalStore(subscribe, currentTheme, currentTheme);

  const toggle = useCallback(() => {
    applyTheme(currentTheme() === 'dark' ? 'light' : 'dark');
  }, []);

  return { theme, toggle };
}
