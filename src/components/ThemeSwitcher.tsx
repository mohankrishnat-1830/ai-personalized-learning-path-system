import React, { useState, useRef, useEffect } from 'react';
import { Palette, Check } from 'lucide-react';
import { THEME_OPTIONS, useTheme } from '../contexts/ThemeContext';
import type { ThemeMode } from '../types/auth';
import './ThemeSwitcher.css';

interface ThemeSwitcherProps {
  onPersistTheme?: (theme: ThemeMode, customAccent?: string, customSecondary?: string) => void;
}

export function ThemeSwitcher({ onPersistTheme }: ThemeSwitcherProps) {
  const {
    theme,
    customAccent,
    customSecondary,
    customBase,
    setTheme,
    setCustomAccent,
    setCustomSecondary,
    setCustomBase,
  } = useTheme();
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleOutside(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const activeLabel = THEME_OPTIONS.find((t) => t.id === theme)?.label || 'Obsidian Dark';

  const handleSelect = (id: ThemeMode) => {
    setTheme(id);
    onPersistTheme?.(id, customAccent, customSecondary);
    if (id !== 'custom') {
      setOpen(false);
    }
  };

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        aria-label="Select interface theme"
        className="theme-switcher__trigger flex items-center gap-2 px-3 py-2 text-xs font-medium rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
      >
        <Palette className="theme-switcher__icon w-3.5 h-3.5 shrink-0" />
        <span>{activeLabel}</span>
      </button>

      {open && (
        <div
          role="menu"
          aria-label="Theme options"
          className="theme-switcher__menu absolute right-0 mt-2 w-72 rounded-xl p-2 z-50"
        >
          <div className="theme-switcher__header px-2.5 py-1.5 text-xs font-semibold">
            Interface Theme (3 Enterprise Modes)
          </div>
          <div className="flex flex-col gap-0.5">
            {THEME_OPTIONS.map((option) => {
              const selected = theme === option.id;
              return (
                <button
                  key={option.id}
                  type="button"
                  role="menuitemradio"
                  aria-checked={selected}
                  onClick={() => handleSelect(option.id)}
                  className={`theme-switcher__option w-full text-left px-2.5 py-2 rounded-lg flex items-start justify-between gap-2 cursor-pointer ${
                    selected ? 'theme-switcher__option--active' : ''
                  }`}
                >
                  <div>
                    <div className="text-xs font-semibold">{option.label}</div>
                    <div className="theme-switcher__desc text-[11px]">{option.description}</div>
                  </div>
                  {selected && <Check className="theme-switcher__check w-3.5 h-3.5 shrink-0 mt-0.5" />}
                </button>
              );
            })}
          </div>

          {theme === 'custom' && (
            <div className="theme-switcher__custom-bar mt-2 pt-2.5 px-2.5 pb-1.5 space-y-2.5">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="font-medium">Surface Mode</span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setCustomBase('dark')}
                    className={`px-2 py-0.5 rounded text-[11px] font-semibold cursor-pointer ${
                      customBase === 'dark' ? 'ui-btn-primary' : 'ui-btn-outline'
                    }`}
                  >
                    Dark
                  </button>
                  <button
                    type="button"
                    onClick={() => setCustomBase('adaptive')}
                    className={`px-2 py-0.5 rounded text-[11px] font-semibold cursor-pointer ${
                      customBase === 'adaptive' ? 'ui-btn-primary' : 'ui-btn-outline'
                    }`}
                  >
                    Daylight
                  </button>
                </div>
              </div>
              <div className="flex items-center justify-between gap-3">
                <label htmlFor="custom-accent-picker" className="text-xs font-medium">
                  Primary Accent
                </label>
                <input
                  id="custom-accent-picker"
                  type="color"
                  value={customAccent}
                  onChange={(e) => {
                    setCustomAccent(e.target.value);
                    onPersistTheme?.('custom', e.target.value, customSecondary);
                  }}
                  className="w-8 h-6 rounded border-0 cursor-pointer bg-transparent"
                />
              </div>
              <div className="flex items-center justify-between gap-3">
                <label htmlFor="custom-secondary-picker" className="text-xs font-medium">
                  Secondary Accent
                </label>
                <input
                  id="custom-secondary-picker"
                  type="color"
                  value={customSecondary}
                  onChange={(e) => {
                    setCustomSecondary(e.target.value);
                    onPersistTheme?.('custom', customAccent, e.target.value);
                  }}
                  className="w-8 h-6 rounded border-0 cursor-pointer bg-transparent"
                />
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
