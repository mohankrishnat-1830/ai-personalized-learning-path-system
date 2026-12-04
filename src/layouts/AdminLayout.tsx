import React, { useEffect, useMemo, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { motion, AnimatePresence, useReducedMotion } from 'motion/react';
import {
  LayoutDashboard,
  Users,
  BookOpen,
  ListTree,
  HelpCircle,
  Code2,
  ClipboardCheck,
  Mic,
  Eye,
  MessageSquare,
  Mail,
  Calendar,
  CalendarDays,
  BarChart3,
  FileSpreadsheet,
  Bell,
  Palette,
  ShieldCheck,
  Settings,
  LogOut,
  Menu,
  X,
  Search,
  PanelLeftClose,
  PanelLeftOpen,
  ChevronDown,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { ThemeSwitcher } from '../components/ThemeSwitcher';
import { PortalBrand } from '../components/PortalBrand';
import { StudentAvatar } from '../components/common/StudentAvatar';
import { CommandPalette, type CommandItem } from '../components/CommandPalette';
import { NotificationCenterPopover } from '../components/NotificationCenterPopover';
import { updateAdminSettings } from '../api/workspaceApi';
import type { ThemeMode } from '../types/auth';
import './AdminLayout.css';

interface AdminNavItem {
  to: string;
  label: string;
  section: string;
  icon: React.ComponentType<{ className?: string }>;
  permissions?: string[];
}

const ADMIN_NAV_ITEMS: AdminNavItem[] = [
  { to: '/admin/dashboard', label: 'Dashboard', section: 'Overview', icon: LayoutDashboard },
  { to: '/admin/analytics', label: 'Course Analytics', section: 'Overview', icon: BarChart3, permissions: ['analytics.view'] },
  { to: '/admin/courses', label: 'Courses & Builder', section: 'Course Management', icon: BookOpen, permissions: ['courses.manage', 'curriculum.manage'] },
  { to: '/admin/topics', label: 'Topics & Media', section: 'Course Management', icon: ListTree, permissions: ['topics.manage', 'curriculum.manage'] },
  { to: '/admin/quizzes', label: 'Quizzes', section: 'Assessments', icon: HelpCircle, permissions: ['quizzes.manage', 'assessments.manage'] },
  { to: '/admin/coding-lab', label: 'Coding & SQL Labs', section: 'Assessments', icon: Code2, permissions: ['coding_lab.manage', 'assessments.manage'] },
  { to: '/admin/mock-tests', label: 'Mock Tests', section: 'Assessments', icon: ClipboardCheck, permissions: ['assessments.manage'] },
  { to: '/admin/interviews', label: 'AI Interviews', section: 'Assessments', icon: Mic, permissions: ['assessments.manage'] },
  { to: '/admin/proctoring', label: 'Proctoring Console', section: 'Assessments', icon: Eye, permissions: ['proctoring.view'] },
  { to: '/admin/students', label: 'Students 360', section: 'Campus & Directory', icon: Users, permissions: ['students.manage'] },
  { to: '/admin/community', label: 'Study Cohorts', section: 'Campus & Directory', icon: MessageSquare, permissions: ['community.moderate'] },
  { to: '/admin/events', label: 'Events', section: 'Campus & Directory', icon: CalendarDays, permissions: ['events.manage'] },
  { to: '/admin/mail', label: 'Mail', section: 'Campus & Directory', icon: Mail },
  { to: '/admin/calendar', label: 'Calendar', section: 'Campus & Directory', icon: Calendar },
  { to: '/admin/reports', label: 'Reports', section: 'Governance', icon: FileSpreadsheet, permissions: ['reports.export'] },
  { to: '/admin/notifications', label: 'Notifications', section: 'Governance', icon: Bell, permissions: ['notifications.broadcast'] },
  { to: '/admin/security', label: 'RBAC & Security', section: 'Governance', icon: ShieldCheck, permissions: ['security.audit', 'managers.assign', 'compliance.manage'] },
  { to: '/admin/settings', label: 'Settings', section: 'Governance', icon: Settings, permissions: ['settings.manage', 'compliance.manage'] },
  { to: '/admin/themes', label: 'Themes', section: 'Customization', icon: Palette },
];

export function AdminLayout() {
  const { user, logout, hasPermission } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [unreadMail, setUnreadMail] = useState(0);
  const [collapsedSections, setCollapsedSections] = useState<Record<string, boolean>>({});
  const prefersReducedMotion = useReducedMotion();

  const visibleNavItems = useMemo(
    () =>
      ADMIN_NAV_ITEMS.filter((item) => {
        if (!item.permissions || item.permissions.length === 0) return true;
        return item.permissions.some((p) => hasPermission(p));
      }),
    [hasPermission],
  );

  const commandItems: CommandItem[] = useMemo(
    () =>
      visibleNavItems.map((item) => ({
        label: item.label,
        section: item.section,
        to: item.to,
      })),
    [visibleNavItems],
  );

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
    navigate('/admin/login');
  };

  const handlePersistTheme = async (
    nextTheme: ThemeMode,
    nextAccent?: string,
    nextSecondary?: string,
  ) => {
    if (!hasPermission('settings.manage')) return;
    try {
      await updateAdminSettings({
        default_theme: nextTheme,
        ...(nextAccent ? { custom_accent: nextAccent } : {}),
        ...(nextSecondary ? { custom_secondary: nextSecondary } : {}),
      });
    } catch {
      // Non-blocking theme preview persistence
    }
  };

  const roleTitle =
    user?.role_label ||
    (user?.role === 'super_admin'
      ? 'Super Administrator'
      : user?.role === 'instructor'
        ? 'Faculty Instructor'
        : user?.role === 'content_manager'
          ? 'Curriculum & Assessment Manager'
          : 'Program Administrator');

  const navSections = useMemo(() => {
    const groups: Array<{ section: string; items: AdminNavItem[] }> = [];
    for (const item of visibleNavItems) {
      let grp = groups.find((g) => g.section === item.section);
      if (!grp) {
        grp = { section: item.section, items: [] };
        groups.push(grp);
      }
      grp.items.push(item);
    }
    return groups;
  }, [visibleNavItems]);

  const activeItem = visibleNavItems.find((item) => location.pathname.startsWith(item.to));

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
          className={`admin-shell__brand-bar px-4 py-3.5 flex items-center ${
            isDesktopCollapsed ? 'justify-center' : 'justify-between gap-2'
          }`}
        >
          {!isDesktopCollapsed ? (
            <PortalBrand to="/admin/dashboard" />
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
            aria-label="Close admin menu"
            className="admin-shell__collapse-btn lg:hidden p-1.5 rounded-lg cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
          {!isDesktopCollapsed && (
            <button
              type="button"
              onClick={() => setCollapsed(true)}
              title="Collapse sidebar"
              aria-label="Collapse sidebar"
              className="admin-shell__collapse-btn hidden lg:inline-flex p-1.5 rounded-lg cursor-pointer"
            >
              <PanelLeftClose className="w-4 h-4" />
            </button>
          )}
        </div>

        {!isDesktopCollapsed && (
          <div className="px-3 pt-3 pb-1 space-y-2">
            <div className="admin-shell__role-caption px-1 text-[11px] font-semibold tracking-wide flex items-center justify-between gap-2">
              <span className="truncate">{roleTitle}</span>
              <span className="admin-shell__rbac-pill px-1.5 py-0.5 rounded font-mono-tabular text-[10px]">
                RBAC
              </span>
            </div>
            <button
              type="button"
              onClick={() => setPaletteOpen(true)}
              className="admin-shell__sidebar-search w-full px-3 py-2 rounded-xl text-xs flex items-center justify-between gap-2 cursor-pointer"
            >
              <span className="flex items-center gap-2 truncate">
                <Search className="w-3.5 h-3.5 shrink-0" />
                <span>Quick search…</span>
              </span>
              <kbd className="admin-shell__kbd px-1.5 py-0.5 rounded text-[10px] font-mono-tabular">
                Ctrl K
              </kbd>
            </button>
          </div>
        )}

        <nav aria-label="Admin portal navigation" className="admin-shell__nav flex-1 overflow-y-auto px-3 py-2.5 space-y-1">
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
                    className="admin-shell__section-toggle w-full px-3 pb-1.5 pt-0.5 flex items-center justify-between text-[10px] font-bold cursor-pointer"
                  >
                    <span className="admin-shell__section-label">{group.section}</span>
                    <motion.span
                      animate={{ rotate: isSectionCollapsed ? -90 : 0 }}
                      transition={prefersReducedMotion ? { duration: 0 } : { duration: 0.18 }}
                      className="admin-shell__section-chevron"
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
                            className={`admin-shell__nav-link relative flex items-center ${
                              isDesktopCollapsed ? 'justify-center px-2 py-2.5' : 'gap-3 px-3 py-2'
                            } rounded-xl text-[13px] font-medium whitespace-nowrap ${
                              isActive ? 'admin-shell__nav-link--active' : ''
                            }`}
                          >
                            {isActive && (
                              <motion.span
                                layoutId={`admin-nav-pill-${variant}`}
                                transition={pillTransition}
                                className="admin-shell__active-pill sidebar-active-gradient absolute inset-0 rounded-xl"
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
                              <Icon className="admin-shell__nav-icon w-4 h-4 shrink-0" />
                              {!isDesktopCollapsed && (
                                <span className="truncate flex-1 flex items-center justify-between gap-2">
                                  <span className="truncate">{item.label}</span>
                                  {item.to === '/admin/mail' && unreadMail > 0 && (
                                    <span className="admin-shell__unread-badge px-1.5 py-0.5 rounded-md font-mono-tabular text-[10px] font-bold">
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

        <div className="admin-shell__sidebar-footer p-3 space-y-1.5">
          {!isDesktopCollapsed && (
            <NavLink
              to="/admin/settings"
              onClick={() => setMobileOpen(false)}
              className="admin-shell__user-card px-2.5 py-2 rounded-xl flex items-center gap-2.5 hover:opacity-95 transition-opacity"
            >
              <StudentAvatar name={user?.full_name} avatarUrl={user?.avatar_url} size="sm" />
              <div className="min-w-0 flex-1">
                <div className="text-xs font-semibold truncate">{user?.full_name || 'Administrator'}</div>
                <div className="admin-shell__user-meta text-[10px] truncate">{roleTitle}</div>
              </div>
            </NavLink>
          )}
          {isDesktopCollapsed && (
            <button
              type="button"
              onClick={() => setCollapsed(false)}
              title="Expand sidebar"
              aria-label="Expand sidebar"
              className="admin-shell__collapse-btn w-full flex items-center justify-center py-2 rounded-xl cursor-pointer"
            >
              <PanelLeftOpen className="w-4 h-4" />
            </button>
          )}
          <button
            type="button"
            onClick={handleLogout}
            title={isDesktopCollapsed ? 'Sign Out' : undefined}
            className={`admin-shell__nav-link w-full flex items-center ${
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
    <div className="admin-shell min-h-screen flex">
      <aside
        className={`admin-shell__sidebar hidden lg:flex lg:flex-col lg:fixed lg:inset-y-0 z-30 transition-[width] duration-200 ${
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
              className="admin-shell__backdrop fixed inset-0"
              onClick={() => setMobileOpen(false)}
              aria-hidden="true"
            />
            <motion.aside
              initial={{ x: -260 }}
              animate={{ x: 0 }}
              exit={{ x: -260 }}
              transition={{ type: 'tween', duration: 0.2 }}
              className="admin-shell__mobile-drawer relative w-64 max-w-full h-full z-10 flex flex-col"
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
        <header className="admin-shell__topbar sticky top-0 z-20 px-4 sm:px-8 py-3 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open admin menu"
              className="admin-shell__menu-btn lg:hidden p-2 rounded-xl cursor-pointer"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="admin-shell__breadcrumb-pill px-3 py-1.5 rounded-xl text-xs truncate flex items-center gap-1.5">
              <span className="admin-shell__breadcrumb-muted hidden sm:inline">
                {activeItem?.section || roleTitle}
              </span>
              <span className="admin-shell__breadcrumb-muted hidden sm:inline" aria-hidden="true">
                /
              </span>
              <span className="admin-shell__breadcrumb-current">{activeItem?.label || 'Operations'}</span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setPaletteOpen(true)}
              className="admin-shell__quick-jump hidden sm:flex items-center gap-2 px-3 py-1.5 rounded-xl text-xs cursor-pointer whitespace-nowrap shrink-0"
            >
              <Search className="w-3.5 h-3.5" />
              <span>Quick Search</span>
              <span className="font-mono-tabular text-[11px] opacity-80">Ctrl+K</span>
            </button>
            <NotificationCenterPopover portal="admin" onMailCountChange={setUnreadMail} />
            <ThemeSwitcher onPersistTheme={handlePersistTheme} />
            <div className="admin-shell__profile-chip flex items-center gap-2 pl-1.5 pr-3 py-1 rounded-xl whitespace-nowrap shrink-0">
              <StudentAvatar name={user?.full_name} avatarUrl={user?.avatar_url} size="sm" />
              <span className="text-xs font-semibold hidden md:inline max-w-[130px] truncate">
                {user?.full_name}
              </span>
            </div>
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
          <span>© 2026 CognifyPath Enterprise Learning Platform · All Instructional Materials Licensed &amp; Audited</span>
          <span>DPDP / GDPR / FERPA Compliant · RBAC &amp; Ownership Enforced</span>
        </footer>
      </div>

      <CommandPalette items={commandItems} open={paletteOpen} onClose={() => setPaletteOpen(false)} />
    </div>
  );
}
