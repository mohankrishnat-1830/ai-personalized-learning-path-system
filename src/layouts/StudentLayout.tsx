import React, { useEffect, useMemo, useState } from 'react';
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
  Sparkles,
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
  { to: '/student/dashboard', label: 'Dashboard', section: 'Learning', icon: LayoutDashboard },
  { to: '/student/my-learning', label: 'My Learning', section: 'Learning', icon: BookOpen },
  { to: '/student/explore-courses', label: 'Explore Courses', section: 'Learning', icon: Compass },
  { to: '/student/recommendations', label: 'Recommended For You', section: 'Learning', icon: Sparkles },
  { to: '/student/ai-learning-path', label: 'AI Learning Path', section: 'Learning', icon: Route },
  { to: '/student/analytics', label: 'Progress Analytics', section: 'Learning', icon: BarChart3 },
  { to: '/student/coding-lab', label: 'Coding Lab', section: 'Assessments', icon: Code2 },
  { to: '/student/mock-tests', label: 'Mock Tests', section: 'Assessments', icon: ClipboardCheck },
  { to: '/student/ai-interview', label: 'AI Interview', section: 'Assessments', icon: Mic },
  { to: '/student/proctoring-policy', label: 'Exam Integrity', section: 'Assessments', icon: ShieldCheck },
  { to: '/student/mail', label: 'Mail', section: 'Workspace', icon: Mail },
  { to: '/student/calendar', label: 'Calendar', section: 'Workspace', icon: Calendar },
  { to: '/student/notes', label: 'Notes', section: 'Workspace', icon: StickyNote },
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

  // Copy/paste is NOT restricted globally. Clipboard lockdown is enforced only inside
  // proctored assessments (quizzes, coding labs, mock tests, AI interview) by AssessmentProctorShell.
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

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
          className={`student-shell__brand-bar px-4 py-3.5 flex items-center ${
            isDesktopCollapsed ? 'justify-center' : 'justify-between gap-2'
          }`}
        >
          {!isDesktopCollapsed ? (
            <div className="flex items-center gap-2 min-w-0">
              <PortalBrand to="/student/dashboard" />
              <span className="student-shell__portal-pill px-1.5 py-0.5 rounded-md text-[10px] font-semibold uppercase tracking-wider shrink-0">
                Student
              </span>
            </div>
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

        {!isDesktopCollapsed && (
          <div className="px-3 pt-3 pb-1">
            <button
              type="button"
              onClick={() => setPaletteOpen(true)}
              className="student-shell__sidebar-search w-full px-3 py-2 rounded-xl text-xs flex items-center justify-between gap-2 cursor-pointer"
            >
              <span className="flex items-center gap-2 truncate">
                <Search className="w-3.5 h-3.5 shrink-0" />
                <span>Quick search…</span>
              </span>
              <kbd className="student-shell__kbd px-1.5 py-0.5 rounded text-[10px] font-mono-tabular">
                Ctrl K
              </kbd>
            </button>
          </div>
        )}

        <nav aria-label="Student portal navigation" className="student-shell__nav flex-1 overflow-y-auto px-3 py-2.5 space-y-1">
          {navSections.map((group, groupIdx) => {
            const isSectionCollapsed = !isDesktopCollapsed && Boolean(collapsedSections[group.section]);
            return (
              <div
                key={group.section}
                className={groupIdx > 0 && !isDesktopCollapsed ? 'pt-3' : ''}
              >
                {!isDesktopCollapsed && (
                  <button
                    type="button"
                    onClick={() => toggleSection(group.section)}
                    aria-expanded={!isSectionCollapsed}
                    className="student-shell__section-toggle w-full px-3 pb-1.5 pt-0.5 flex items-center justify-between text-[10px] font-bold cursor-pointer"
                  >
                    <span className="student-shell__section-label">{group.section}</span>
                    <motion.span
                      animate={{ rotate: isSectionCollapsed ? -90 : 0 }}
                      transition={prefersReducedMotion ? { duration: 0 } : { duration: 0.18 }}
                      className="student-shell__section-chevron"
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
                              isDesktopCollapsed ? 'justify-center px-2 py-2.5' : 'gap-3 px-3 py-2'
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
                                isDesktopCollapsed ? 'justify-center' : 'gap-3'
                              }`}
                            >
                              <Icon className="student-shell__nav-icon w-4 h-4 shrink-0" />
                              {!isDesktopCollapsed && (
                                <span className="truncate flex-1 flex items-center justify-between gap-2">
                                  <span className="truncate">{item.label}</span>
                                  {item.to === '/student/mail' && unreadMail > 0 && (
                                    <span className="student-shell__unread-badge px-1.5 py-0.5 rounded-md font-mono-tabular text-[10px] font-bold">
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
            <NavLink
              to="/student/settings"
              onClick={() => setMobileOpen(false)}
              className="student-shell__user-card px-2.5 py-2 rounded-xl flex items-center gap-2.5 hover:opacity-95 transition-opacity"
            >
              <StudentAvatar name={user?.full_name} avatarUrl={user?.avatar_url} size="sm" />
              <div className="min-w-0 flex-1">
                <div className="text-xs font-semibold truncate">{user?.full_name || 'Student'}</div>
                <div className="student-shell__user-meta text-[10px] truncate">
                  {user?.department || 'Academic Workspace'}
                </div>
              </div>
            </NavLink>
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
            } py-2 rounded-xl text-[13px] font-medium cursor-pointer whitespace-nowrap`}
          >
            <LogOut className="w-4 h-4 shrink-0" />
            {!isDesktopCollapsed && <span>Sign Out</span>}
          </button>
        </div>
      </div>
    );
  };

  return (
    <div className="student-shell min-h-screen flex">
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
          <span>DPDP / GDPR / FERPA Compliant · Assessments are proctored</span>
        </footer>
      </div>

      <CommandPalette items={COMMAND_ITEMS} open={paletteOpen} onClose={() => setPaletteOpen(false)} />
    </div>
  );
}
