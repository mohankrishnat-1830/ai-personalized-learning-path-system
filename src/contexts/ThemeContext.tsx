import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type { ThemeMode } from '../types/auth';

export type CustomSurfaceBase = 'dark' | 'adaptive';

interface ThemeContextValue {
  theme: ThemeMode;
  customAccent: string;
  customSecondary: string;
  customBase: CustomSurfaceBase;
  setTheme: (theme: ThemeMode) => void;
  setCustomAccent: (hex: string) => void;
  setCustomSecondary: (hex: string) => void;
  setCustomBase: (base: CustomSurfaceBase) => void;
}

const STORAGE_KEY = 'cognifypath_theme_prefs';
const VALID_THEMES: ReadonlySet<string> = new Set(['adaptive', 'dark', 'custom']);
const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

export const THEME_OPTIONS: Array<{ id: ThemeMode; label: string; description: string }> = [
  {
    id: 'dark',
    label: 'Obsidian Dark',
    description: 'Deep black-first studio canvas with carbon cards and crisp white type',
  },
  {
    id: 'adaptive',
    label: 'Enterprise Adaptive',
    description: 'Obsidian navigation sidebar paired with bright daylight reading surfaces',
  },
  {
    id: 'custom',
    label: 'Custom Theme',
    description: 'Personalize primary accent, secondary accent, and surface contrast',
  },
];

export function normalizeThemeMode(raw?: string | null): ThemeMode {
  if (raw && VALID_THEMES.has(raw)) {
    return raw as ThemeMode;
  }
  return 'dark';
}

function readStoredThemePrefs(): {
  theme: ThemeMode;
  customAccent: string;
  customSecondary: string;
  customBase: CustomSurfaceBase;
} {
  if (typeof window === 'undefined') {
    return { theme: 'dark', customAccent: '#3b82f6', customSecondary: '#10b981', customBase: 'dark' };
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return { theme: 'dark', customAccent: '#3b82f6', customSecondary: '#10b981', customBase: 'dark' };
    }
    const parsed = JSON.parse(raw) as Record<string, string>;
    return {
      theme: normalizeThemeMode(parsed.theme),
      customAccent: HEX_COLOR_RE.test(parsed.customAccent || '') ? parsed.customAccent : '#3b82f6',
      customSecondary: HEX_COLOR_RE.test(parsed.customSecondary || '') ? parsed.customSecondary : '#10b981',
      customBase: parsed.customBase === 'adaptive' ? 'adaptive' : 'dark',
    };
  } catch {
    return { theme: 'dark', customAccent: '#3b82f6', customSecondary: '#10b981', customBase: 'dark' };
  }
}

const ThemeContext = createContext<ThemeContextValue | undefined>(undefined);

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const initial = readStoredThemePrefs();
  const [theme, setThemeState] = useState<ThemeMode>(initial.theme);
  const [customAccent, setCustomAccentState] = useState<string>(initial.customAccent);
  const [customSecondary, setCustomSecondaryState] = useState<string>(initial.customSecondary);
  const [customBase, setCustomBaseState] = useState<CustomSurfaceBase>(initial.customBase);

  const setTheme = useCallback((next: ThemeMode) => {
    setThemeState(normalizeThemeMode(next));
  }, []);

  const setCustomAccent = useCallback((hex: string) => {
    if (HEX_COLOR_RE.test(hex.trim())) {
      setCustomAccentState(hex.trim());
    }
  }, []);

  const setCustomSecondary = useCallback((hex: string) => {
    if (HEX_COLOR_RE.test(hex.trim())) {
      setCustomSecondaryState(hex.trim());
    }
  }, []);

  const setCustomBase = useCallback((base: CustomSurfaceBase) => {
    setCustomBaseState(base === 'adaptive' ? 'adaptive' : 'dark');
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    const isDarkSurface = theme === 'dark' || (theme === 'custom' && customBase === 'dark');
    root.setAttribute('data-theme', isDarkSurface ? 'dark' : 'adaptive');
    root.style.colorScheme = isDarkSurface ? 'dark' : 'light';

    if (isDarkSurface) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }

    if (theme === 'custom') {
      root.style.setProperty('--accent-primary', customAccent);
      root.style.setProperty(
        '--accent-primary-hover',
        `color-mix(in srgb, ${customAccent} 84%, #000000)`,
      );
      root.style.setProperty('--accent-secondary', customSecondary);
      root.style.setProperty('--accent-cyan', customSecondary);
      root.style.setProperty('--accent-soft', `color-mix(in srgb, ${customAccent} 16%, transparent)`);
      root.style.setProperty(
        '--accent-gradient',
        `linear-gradient(135deg, ${customAccent} 0%, ${customSecondary} 100%)`,
      );
    } else {
      root.style.removeProperty('--accent-primary');
      root.style.removeProperty('--accent-primary-hover');
      root.style.removeProperty('--accent-secondary');
      root.style.removeProperty('--accent-cyan');
      root.style.removeProperty('--accent-soft');
      root.style.removeProperty('--accent-gradient');
    }

    try {
      window.localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({ theme, customAccent, customSecondary, customBase }),
      );
    } catch {
      // Ignore storage quota errors
    }
  }, [theme, customAccent, customSecondary, customBase]);

  return (
    <ThemeContext.Provider
      value={{
        theme,
        customAccent,
        customSecondary,
        customBase,
        setTheme,
        setCustomAccent,
        setCustomSecondary,
        setCustomBase,
      }}
    >
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) {
    throw new Error('useTheme must be used inside ThemeProvider');
  }
  return ctx;
}
