import { useCallback, useState } from 'react';

export type Theme = 'light' | 'dark';

// Kept in sync with the boot script in index.html.
const STORAGE_KEY = 'teamusic_theme';
const THEME_COLOR = { light: '#F7F5F2', dark: '#141211' } as const;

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
}

export function useTheme() {
  const [theme, setTheme] = useState<Theme>(currentTheme);

  const toggle = useCallback(() => {
    const next: Theme = currentTheme() === 'dark' ? 'light' : 'dark';
    applyTheme(next);
    setTheme(next);
  }, []);

  return { theme, toggle };
}
