import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { motion, AnimatePresence, useReducedMotion } from 'motion/react';
import {
  LayoutDashboard,
  BookOpen,
  Compass,
  Route,
  Code2,
  ClipboardCheck,
  Mic,
  Mail,
  MessagesSquare,
  Calendar,
  CalendarDays,
  Briefcase,
  BarChart3,
  StickyNote,
  Settings,
  LogOut,
  Menu,
  X,
  Search,
  PanelLeftClose,
  PanelLeftOpen,
  ShieldCheck,
  Lock,
  ChevronDown,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useTheme } from '../contexts/ThemeContext';
import { ThemeSwitcher } from '../components/ThemeSwitcher';
import { PortalBrand } from '../components/PortalBrand';
import { StudentAvatar } from '../components/common/StudentAvatar';
import { CommandPalette, type CommandItem } from '../components/CommandPalette';
import { NotificationCenterPopover } from '../components/NotificationCenterPopover';
import { updateStudentProfile } from '../api/dashboardApi';
import type { ThemeMode } from '../types/auth';
import './StudentLayout.css';

const STUDENT_NAV_ITEMS = [
  { to: '/student/dashboard', label: 'Dashboard', section: 'Workspace', icon: LayoutDashboard },
  { to: '/student/mail', label: 'Mail', section: 'Workspace', icon: Mail },
  { to: '/student/calendar', label: 'Calendar', section: 'Workspace', icon: Calendar },
  { to: '/student/notes', label: 'Notes', section: 'Workspace', icon: StickyNote },
  { to: '/student/my-learning', label: 'My Learning', section: 'Learning', icon: BookOpen },
  { to: '/student/explore-courses', label: 'Explore Courses', section: 'Learning', icon: Compass },
  { to: '/student/ai-learning-path', label: 'AI Learning Path', section: 'Learning', icon: Route },
  { to: '/student/analytics', label: 'Analytics', section: 'Learning', icon: BarChart3 },
  { to: '/student/coding-lab', label: 'Coding Lab', section: 'Practice & Labs', icon: Code2 },
  { to: '/student/mock-tests', label: 'Mock Tests', section: 'Practice & Labs', icon: ClipboardCheck },
  { to: '/student/ai-interview', label: 'AI Interview', section: 'Practice & Labs', icon: Mic },
  { to: '/student/proctoring-policy', label: 'Exam Integrity', section: 'Practice & Labs', icon: ShieldCheck },
  { to: '/student/study-groups', label: 'Study Cohorts', section: 'Community & Career', icon: MessagesSquare },
  { to: '/student/events', label: 'Events', section: 'Community & Career', icon: CalendarDays },
  { to: '/student/portfolio', label: 'Portfolio', section: 'Community & Career', icon: Briefcase },
  { to: '/student/settings', label: 'Settings', section: 'Account', icon: Settings },
];

const COMMAND_ITEMS: CommandItem[] = [
  ...STUDENT_NAV_ITEMS.map((item) => ({
    label: item.label,
    section: item.section,
    to: item.to,
  })),
  { label: 'Notification Center', section: 'Dashboard & Alerts', to: '/student/notifications' },
];

export function StudentLayout() {
  const { user, logout, setUser } = useAuth();
  const { customAccent, customSecondary } = useTheme();
  const navigate = useNavigate();
  const location = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [unreadMail, setUnreadMail] = useState(0);
  const [collapsedSections, setCollapsedSections] = useState<Record<string, boolean>>({});
  const prefersReducedMotion = useReducedMotion();
  const [copyToast, setCopyToast] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const triggerIntegrityToast = useCallback((msg: string) => {
    setCopyToast(msg);
    if (toastTimerRef.current) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setCopyToast(null);
    }, 3200);
  }, []);

  // Enforce global Copy / Cut / Paste / Context-Menu / Drag-Drop restrictions across Student Portal
  useEffect(() => {
    const onCopy = (e: ClipboardEvent) => {
      e.preventDefault();
      triggerIntegrityToast('Copy is restricted across the Student Portal for academic integrity.');
    };
    const onCut = (e: ClipboardEvent) => {
      e.preventDefault();
      triggerIntegrityToast('Cut is restricted across the Student Portal for academic integrity.');
    };
    const onPaste = (e: ClipboardEvent) => {
      e.preventDefault();
      triggerIntegrityToast('Paste is disabled across quizzes, coding labs, and student workspaces.');
    };
    const onDrop = (e: DragEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'TEXTAREA' || target.tagName === 'INPUT')) {
        e.preventDefault();
        triggerIntegrityToast('Drag-and-drop text injection is restricted in the Student Portal.');
      }
    };
    const onContextMenu = (e: MouseEvent) => {
      e.preventDefault();
      triggerIntegrityToast('Context menu is restricted inside the Student Portal.');
    };
    const onKeyDown = (e: KeyboardEvent) => {
      const key = e.key.toLowerCase();
      if ((e.ctrlKey || e.metaKey) && key === 'k') {
        e.preventDefault();
        setPaletteOpen((prev) => !prev);
        return;
      }
      const isClipboardShortcut =
        ((e.ctrlKey || e.metaKey) && ['c', 'v', 'x', 'u'].includes(key)) ||
        (e.shiftKey && e.key === 'Insert') ||
        ((e.ctrlKey || e.metaKey) && e.key === 'Insert');
      if (isClipboardShortcut) {
        e.preventDefault();
        triggerIntegrityToast(
          `Clipboard shortcut (${e.ctrlKey || e.metaKey ? 'Ctrl/Cmd+' : ''}${e.key.toUpperCase()}) is disabled across the Student Portal.`,
        );
      }
    };

    document.addEventListener('copy', onCopy, true);
    document.addEventListener('cut', onCut, true);
    document.addEventListener('paste', onPaste, true);
    document.addEventListener('drop', onDrop, true);
    document.addEventListener('contextmenu', onContextMenu, true);
    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      document.removeEventListener('copy', onCopy, true);
      document.removeEventListener('cut', onCut, true);
      document.removeEventListener('paste', onPaste, true);
      document.removeEventListener('drop', onDrop, true);
      document.removeEventListener('contextmenu', onContextMenu, true);
      window.removeEventListener('keydown', onKeyDown, true);
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    };
  }, [triggerIntegrityToast]);

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  const handlePersistTheme = async (
    nextTheme: ThemeMode,
    nextAccent?: string,
    nextSecondary?: string,
  ) => {
    try {
      const updated = await updateStudentProfile({
        theme_preference: nextTheme,
        custom_accent: nextAccent || customAccent,
        custom_secondary: nextSecondary || customSecondary,
      });
      setUser(updated);
    } catch {
      // Non-blocking UI preference update
    }
  };

  const navSections = useMemo(() => {
    const groups: Array<{ section: string; items: typeof STUDENT_NAV_ITEMS }> = [];
    for (const item of STUDENT_NAV_ITEMS) {
      let grp = groups.find((g) => g.section === item.section);
      if (!grp) {
        grp = { section: item.section, items: [] };
        groups.push(grp);
      }
      grp.items.push(item);
    }
    return groups;
  }, []);

  const activeItem =
    STUDENT_NAV_ITEMS.find((item) => location.pathname.startsWith(item.to)) ||
    (location.pathname.startsWith('/student/notifications')
      ? { label: 'Notifications', section: 'Workspace' }
      : undefined);

  const toggleSection = (section: string) => {
    setCollapsedSections((prev) => ({ ...prev, [section]: !prev[section] }));
  };

  const renderSidebarContent = (isDesktopCollapsed: boolean, variant: 'desktop' | 'mobile') => {
    const pillTransition = prefersReducedMotion
      ? { duration: 0 }
      : { type: 'spring' as const, stiffness: 420, damping: 32, mass: 0.85 };

    return (
      <div className="flex flex-col h-full relative">
        <div
          className={`student-shell__brand-bar px-4 py-4 flex items-center ${
            isDesktopCollapsed ? 'justify-center' : 'justify-between'
          }`}
        >
          {!isDesktopCollapsed ? (
            <PortalBrand to="/student/dashboard" inverted />
          ) : (
            <button
              type="button"
              onClick={() => setCollapsed(false)}
              title="Expand sidebar"
              className="w-9 h-9 rounded-lg flex items-center justify-center text-white font-display font-bold text-sm cursor-pointer gradient-accent-btn"
            >
              CP
            </button>
          )}
          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            aria-label="Close navigation menu"
            className="student-shell__collapse-btn lg:hidden p-1.5 rounded-lg cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
          {!isDesktopCollapsed && (
            <button
              type="button"
              onClick={() => setCollapsed(true)}
              title="Collapse sidebar"
              aria-label="Collapse sidebar"
              className="student-shell__collapse-btn hidden lg:inline-flex p-1.5 rounded-lg cursor-pointer"
            >
              <PanelLeftClose className="w-4 h-4" />
            </button>
          )}
        </div>

        <nav aria-label="Student portal navigation" className="student-shell__nav flex-1 overflow-y-auto px-3 py-3 space-y-2">
          {navSections.map((group, groupIdx) => {
            const isSectionCollapsed = !isDesktopCollapsed && Boolean(collapsedSections[group.section]);
            return (
              <div
                key={group.section}
                className={groupIdx > 0 && !isDesktopCollapsed ? 'student-shell__section-divider pt-2.5' : ''}
              >
                {!isDesktopCollapsed && (
                  <button
                    type="button"
                    onClick={() => toggleSection(group.section)}
                    aria-expanded={!isSectionCollapsed}
                    className="student-shell__section-toggle w-full px-2.5 pb-1.5 pt-0.5 flex items-center justify-between text-[10px] font-bold cursor-pointer"
                  >
                    <span className="student-shell__section-label">{group.section}</span>
                    <motion.span
                      animate={{ rotate: isSectionCollapsed ? -90 : 0 }}
                      transition={prefersReducedMotion ? { duration: 0 } : { duration: 0.18 }}
                      className="text-slate-500"
                    >
                      <ChevronDown className="w-3 h-3" />
                    </motion.span>
                  </button>
                )}

                <AnimatePresence initial={false}>
                  {!isSectionCollapsed && (
                    <motion.div
                      initial={prefersReducedMotion ? false : { height: 0, opacity: 0 }}
                      animate={{ height: 'auto', opacity: 1 }}
                      exit={prefersReducedMotion ? undefined : { height: 0, opacity: 0 }}
                      transition={prefersReducedMotion ? { duration: 0 } : { duration: 0.2, ease: 'easeOut' }}
                      className="space-y-0.5 overflow-hidden"
                    >
                      {group.items.map((item) => {
                        const Icon = item.icon;
                        const isActive = location.pathname.startsWith(item.to);
                        return (
                          <NavLink
                            key={item.to}
                            to={item.to}
                            title={isDesktopCollapsed ? item.label : undefined}
                            onClick={() => setMobileOpen(false)}
                            className={`student-shell__nav-link relative flex items-center ${
                              isDesktopCollapsed ? 'justify-center px-2 py-2' : 'gap-2.5 px-2.5 py-1.5'
                            } rounded-xl text-[13px] font-medium whitespace-nowrap ${
                              isActive ? 'student-shell__nav-link--active' : ''
                            }`}
                          >
                            {isActive && (
                              <motion.span
                                layoutId={`student-nav-pill-${variant}`}
                                transition={pillTransition}
                                className="student-shell__active-pill sidebar-active-gradient absolute inset-0 rounded-xl"
                                aria-hidden="true"
                              />
                            )}
                            <motion.div
                              whileHover={prefersReducedMotion ? undefined : { x: isDesktopCollapsed ? 0 : 2 }}
                              whileTap={prefersReducedMotion ? undefined : { scale: 0.985 }}
                              transition={{ duration: 0.14 }}
                              className={`relative z-10 flex items-center w-full ${
                                isDesktopCollapsed ? 'justify-center' : 'gap-2.5'
                              }`}
                            >
                              <span
                                className={`student-shell__icon-badge w-7 h-7 rounded-lg flex items-center justify-center shrink-0 transition-colors ${
                                  isActive
                                    ? 'bg-white/15 text-white shadow-sm'
                                    : 'bg-white/[0.04] text-slate-400 group-hover:text-white'
                                }`}
                              >
                                <Icon className="w-3.5 h-3.5" />
                              </span>
                              {!isDesktopCollapsed && (
                                <span className="truncate flex-1 flex items-center justify-between gap-2">
                                  <span className="truncate">{item.label}</span>
                                  {item.to === '/student/mail' && unreadMail > 0 && (
                                    <span className="px-1.5 py-0.5 rounded-md bg-teal-500/20 font-mono-tabular text-[10px] font-bold text-teal-200">
                                      {unreadMail}
                                    </span>
                                  )}
                                </span>
                              )}
                            </motion.div>
                          </NavLink>
                        );
                      })}
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            );
          })}
        </nav>

        <div className="student-shell__sidebar-footer p-3 space-y-1.5">
          {!isDesktopCollapsed && (
            <div className="px-3 py-2 rounded-xl bg-white/[0.03] border border-white/[0.06] flex items-center gap-2 text-[11px] text-slate-300">
              <Lock className="w-3.5 h-3.5 text-amber-400 shrink-0" />
              <span className="truncate">Clipboard Guard Active</span>
            </div>
          )}
          {isDesktopCollapsed && (
            <button
              type="button"
              onClick={() => setCollapsed(false)}
              title="Expand sidebar"
              aria-label="Expand sidebar"
              className="student-shell__collapse-btn w-full flex items-center justify-center py-2 rounded-xl cursor-pointer"
            >
              <PanelLeftOpen className="w-4 h-4" />
            </button>
          )}
          <button
            type="button"
            onClick={handleLogout}
            title={isDesktopCollapsed ? 'Sign Out' : undefined}
            className={`student-shell__nav-link w-full flex items-center ${
              isDesktopCollapsed ? 'justify-center px-2' : 'gap-3 px-3'
            } py-2 rounded-xl text-sm font-medium cursor-pointer whitespace-nowrap`}
          >
            <LogOut className="w-4 h-4 shrink-0" />
            {!isDesktopCollapsed && <span>Sign Out</span>}
          </button>
        </div>
      </div>
    );
  };

  return (
    <div className="student-shell student-portal-protected min-h-screen flex">
      <aside
        className={`student-shell__sidebar hidden lg:flex lg:flex-col lg:fixed lg:inset-y-0 z-30 transition-[width] duration-200 ${
          collapsed ? 'lg:w-[76px]' : 'lg:w-[260px]'
        }`}
      >
        {renderSidebarContent(collapsed, 'desktop')}
      </aside>

      <AnimatePresence>
        {mobileOpen && (
          <div className="fixed inset-0 z-50 lg:hidden flex">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="student-shell__backdrop fixed inset-0"
              onClick={() => setMobileOpen(false)}
              aria-hidden="true"
            />
            <motion.aside
              initial={{ x: -260 }}
              animate={{ x: 0 }}
              exit={{ x: -260 }}
              transition={{ type: 'tween', duration: 0.2 }}
              className="student-shell__mobile-drawer relative w-64 max-w-full h-full z-10 flex flex-col"
            >
              {renderSidebarContent(false, 'mobile')}
            </motion.aside>
          </div>
        )}
      </AnimatePresence>

      <div
        className={`flex-1 flex flex-col min-w-0 transition-[padding] duration-200 ${
          collapsed ? 'lg:pl-[76px]' : 'lg:pl-[260px]'
        }`}
      >
        <header className="student-shell__topbar sticky top-0 z-20 px-4 sm:px-8 py-3 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation menu"
              className="student-shell__menu-btn lg:hidden p-2 rounded-xl cursor-pointer"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="student-shell__breadcrumb-pill px-3 py-1.5 rounded-xl text-xs truncate flex items-center gap-1.5">
              <span className="student-shell__breadcrumb-muted hidden sm:inline">
                {activeItem?.section || 'Student'}
              </span>
              <span className="student-shell__breadcrumb-muted hidden sm:inline" aria-hidden="true">
                /
              </span>
              <span className="student-shell__breadcrumb-current">{activeItem?.label || 'Workspace'}</span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setPaletteOpen(true)}
              className="student-shell__quick-jump hidden sm:flex items-center gap-2 px-3 py-1.5 rounded-xl text-xs cursor-pointer whitespace-nowrap shrink-0"
            >
              <Search className="w-3.5 h-3.5" />
              <span>Quick Search</span>
              <span className="font-mono-tabular text-[11px] opacity-80">Ctrl+K</span>
            </button>
            <NotificationCenterPopover portal="student" onMailCountChange={setUnreadMail} />
            <ThemeSwitcher onPersistTheme={handlePersistTheme} />
            <NavLink
              to="/student/settings"
              className="student-shell__profile-link flex items-center gap-2 pl-1.5 pr-3 py-1 rounded-xl whitespace-nowrap shrink-0"
            >
              <StudentAvatar name={user?.full_name} avatarUrl={user?.avatar_url} size="sm" />
              <span className="text-xs font-semibold hidden md:inline max-w-[130px] truncate">
                {user?.full_name}
              </span>
            </NavLink>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-7 lg:p-8 max-w-[1400px] w-full mx-auto">
          <motion.div
            key={location.pathname}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
          >
            <Outlet />
          </motion.div>
        </main>

        <footer className="px-4 sm:px-8 py-3.5 text-[11px] ui-text-muted border-t border-[var(--border-hairline)] flex flex-wrap items-center justify-between gap-2 max-w-[1400px] w-full mx-auto">
          <span>© 2026 CognifyPath Enterprise Learning · Protected Institutional Content (Redistribution Prohibited)</span>
          <span>DPDP / GDPR / FERPA Compliant · Copy-Paste Guarded</span>
        </footer>
      </div>

      <AnimatePresence>
        {copyToast && (
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 12 }}
            role="status"
            className="student-shell__integrity-toast fixed bottom-5 right-5 z-50 px-4 py-3 rounded-xl text-xs font-medium flex items-center gap-2.5 max-w-sm"
          >
            <Lock className="w-4 h-4 text-amber-400 shrink-0" />
            <span>{copyToast}</span>
          </motion.div>
        )}
      </AnimatePresence>

      <CommandPalette items={COMMAND_ITEMS} open={paletteOpen} onClose={() => setPaletteOpen(false)} />
    </div>
  );
}
