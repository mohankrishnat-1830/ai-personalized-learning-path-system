import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { CornerDownLeft, Loader2, Search, X } from 'lucide-react';
import { searchQuickEntities } from '../api/calendarApi';
import type { QuickSearchResult } from '../types/platform';
import './CommandPalette.css';

export interface CommandItem {
  label: string;
  section: string;
  to: string;
  keywords?: string;
}

interface UnifiedPaletteEntry {
  id: string;
  title: string;
  subtitle: string;
  type: string;
  path: string;
}

interface CommandPaletteProps {
  items: CommandItem[];
  open: boolean;
  onClose: () => void;
}

export function CommandPalette({ items, open, onClose }: CommandPaletteProps) {
  const navigate = useNavigate();
  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [remoteResults, setRemoteResults] = useState<QuickSearchResult[]>([]);
  const [searching, setSearching] = useState(false);

  useEffect(() => {
    if (!open) return;
    const trimmed = query.trim();
    if (!trimmed) {
      setRemoteResults([]);
      setSearching(false);
      return;
    }

    let cancelled = false;
    setSearching(true);
    const timer = window.setTimeout(() => {
      searchQuickEntities(trimmed)
        .then((res) => {
          if (!cancelled) setRemoteResults(res);
        })
        .catch(() => {
          if (!cancelled) setRemoteResults([]);
        })
        .finally(() => {
          if (!cancelled) setSearching(false);
        });
    }, 180);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [query, open]);

  const combinedResults = useMemo<UnifiedPaletteEntry[]>(() => {
    const q = query.trim().toLowerCase();
    const localRoutes = items
      .filter(
        (item) =>
          !q ||
          item.label.toLowerCase().includes(q) ||
          item.section.toLowerCase().includes(q) ||
          (item.keywords || '').toLowerCase().includes(q),
      )
      .slice(0, q ? 6 : 10)
      .map((item) => ({
        id: `route_${item.to}`,
        title: item.label,
        subtitle: item.section,
        type: 'Workspace',
        path: item.to,
      }));

    const liveEntities = remoteResults.map((r) => ({
      id: r.id,
      title: r.title,
      subtitle: r.subtitle,
      type: r.type,
      path: r.path,
    }));

    return [...liveEntities, ...localRoutes].slice(0, 14);
  }, [items, query, remoteResults]);

  useEffect(() => {
    setSelectedIndex(0);
  }, [query, open]);

  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setSelectedIndex((prev) =>
          combinedResults.length ? (prev + 1) % combinedResults.length : 0,
        );
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setSelectedIndex((prev) =>
          combinedResults.length ? (prev - 1 + combinedResults.length) % combinedResults.length : 0,
        );
      } else if (e.key === 'Enter' && combinedResults[selectedIndex]) {
        e.preventDefault();
        navigate(combinedResults[selectedIndex].path);
        onClose();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, combinedResults, selectedIndex, navigate, onClose]);

  if (!open) return null;

  return (
    <div
      className="command-palette__backdrop fixed inset-0 z-50 flex items-start justify-center pt-[10vh] px-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Unified quick search"
    >
      <div
        className="command-palette__panel w-full max-w-2xl rounded-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="command-palette__search-bar flex items-center gap-3 px-4 py-3.5">
          {searching ? (
            <Loader2 className="command-palette__icon-muted w-4 h-4 shrink-0 animate-spin" />
          ) : (
            <Search className="command-palette__icon-muted w-4 h-4 shrink-0" />
          )}
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search courses, mail threads, calendar, study cohorts, students, or modules..."
            className="command-palette__input w-full text-sm bg-transparent outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="Close quick search"
            className="command-palette__icon-muted p-1 rounded-md cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="max-h-96 overflow-y-auto p-2 space-y-0.5">
          {combinedResults.length > 0 ? (
            combinedResults.map((item, idx) => {
              const active = idx === selectedIndex;
              return (
                <button
                  key={item.id}
                  type="button"
                  onMouseEnter={() => setSelectedIndex(idx)}
                  onClick={() => {
                    navigate(item.path);
                    onClose();
                  }}
                  className={`command-palette__item w-full flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl text-left cursor-pointer ${
                    active ? 'command-palette__item--active' : ''
                  }`}
                >
                  <div className="min-w-0">
                    <div className="text-sm font-semibold truncate">{item.title}</div>
                    <div className="command-palette__section text-[11px] truncate">{item.subtitle}</div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="command-palette__type-tag px-2 py-0.5 rounded-md text-[10px] font-semibold">
                      {item.type}
                    </span>
                    {active && <CornerDownLeft className="w-3.5 h-3.5 shrink-0" />}
                  </div>
                </button>
              );
            })
          ) : (
            <div className="command-palette__empty py-8 text-center text-xs">
              No matching courses, students, mail threads, or routes found.
            </div>
          )}
        </div>

        <div className="command-palette__footer px-4 py-2.5 flex items-center justify-between text-[11px] font-mono-tabular">
          <span>Up/Down to select · Enter to open · Live MongoDB Search</span>
          <span>Esc to close</span>
        </div>
      </div>
    </div>
  );
}
