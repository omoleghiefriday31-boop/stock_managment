'use client';

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';

export type ThemeMode = 'light' | 'dark';

const STORAGE_PREFIX = 'xtremecardz_theme';
const DEFAULT_STAFF_ID = 'staff-admin-1';

function readActiveStaffCookie(): string {
  if (typeof document === 'undefined') return DEFAULT_STAFF_ID;
  const match = document.cookie.match(/(?:^|;\s*)inv_staff_id=([^;]+)/);
  return match ? decodeURIComponent(match[1]) : DEFAULT_STAFF_ID;
}

function getSystemTheme(): ThemeMode {
  if (typeof window === 'undefined' || !window.matchMedia) return 'light';
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

function readStoredTheme(staffId: string): ThemeMode | null {
  if (typeof window === 'undefined') return null;
  try {
    const perUser = window.localStorage.getItem(`${STORAGE_PREFIX}:${staffId}`);
    if (perUser === 'dark' || perUser === 'light') return perUser;
    const globalFallback = window.localStorage.getItem(STORAGE_PREFIX);
    if (globalFallback === 'dark' || globalFallback === 'light') return globalFallback;
  } catch {
    // Ignore storage access restrictions
  }
  return null;
}

function applyDocumentTheme(mode: ThemeMode, animate = false): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  if (animate) {
    root.classList.add('theme-animating');
  }
  root.classList.toggle('dark', mode === 'dark');
  root.dataset.theme = mode;
  root.style.colorScheme = mode;
}

interface ThemeContextValue {
  theme: ThemeMode;
  mounted: boolean;
  setTheme: (next: ThemeMode) => void;
  toggleTheme: () => void;
  syncStaffPreference: (staffId: string) => void;
}

const ThemeContext = createContext<ThemeContextValue>({
  theme: 'light',
  mounted: false,
  setTheme: () => {},
  toggleTheme: () => {},
  syncStaffPreference: () => {},
});

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [staffId, setStaffId] = useState<string>(DEFAULT_STAFF_ID);
  const [theme, setThemeState] = useState<ThemeMode>('light');
  const [mounted, setMounted] = useState(false);
  const animTimerRef = useRef<number | null>(null);

  const triggerAnimationWindow = useCallback(() => {
    if (typeof window === 'undefined' || typeof document === 'undefined') return;
    if (animTimerRef.current) {
      window.clearTimeout(animTimerRef.current);
    }
    animTimerRef.current = window.setTimeout(() => {
      document.documentElement.classList.remove('theme-animating');
      animTimerRef.current = null;
    }, 280);
  }, []);

  useEffect(() => {
    const activeId = readActiveStaffCookie();
    setStaffId(activeId);
    const saved = readStoredTheme(activeId);
    const resolved = saved ?? getSystemTheme();
    setThemeState(resolved);
    applyDocumentTheme(resolved, false);
    setMounted(true);

    if (!window.matchMedia) return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onSystemChange = (e: MediaQueryListEvent) => {
      const currentStaff = readActiveStaffCookie();
      if (!readStoredTheme(currentStaff)) {
        const next: ThemeMode = e.matches ? 'dark' : 'light';
        setThemeState(next);
        applyDocumentTheme(next, true);
        triggerAnimationWindow();
      }
    };
    mq.addEventListener('change', onSystemChange);
    return () => {
      mq.removeEventListener('change', onSystemChange);
      if (animTimerRef.current) {
        window.clearTimeout(animTimerRef.current);
      }
    };
  }, [triggerAnimationWindow]);

  const setTheme = useCallback(
    (next: ThemeMode) => {
      setThemeState(next);
      applyDocumentTheme(next, true);
      triggerAnimationWindow();
      try {
        window.localStorage.setItem(`${STORAGE_PREFIX}:${staffId}`, next);
        window.localStorage.setItem(STORAGE_PREFIX, next);
      } catch {
        // Ignore storage write failures
      }
    },
    [staffId, triggerAnimationWindow]
  );

  const toggleTheme = useCallback(() => {
    setTheme(theme === 'dark' ? 'light' : 'dark');
  }, [theme, setTheme]);

  const syncStaffPreference = useCallback(
    (nextStaffId: string) => {
      setStaffId(nextStaffId);
      const savedForUser = (() => {
        try {
          const val = window.localStorage.getItem(`${STORAGE_PREFIX}:${nextStaffId}`);
          return val === 'dark' || val === 'light' ? val : null;
        } catch {
          return null;
        }
      })();
      const target = savedForUser ?? getSystemTheme();
      if (target !== theme) {
        setThemeState(target);
        applyDocumentTheme(target, true);
        triggerAnimationWindow();
      }
    },
    [theme, triggerAnimationWindow]
  );

  return (
    <ThemeContext.Provider
      value={{ theme, mounted, setTheme, toggleTheme, syncStaffPreference }}
    >
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme(): ThemeContextValue {
  return useContext(ThemeContext);
}
