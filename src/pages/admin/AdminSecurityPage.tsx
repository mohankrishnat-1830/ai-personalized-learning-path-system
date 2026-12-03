import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  KeyRound,
  LogOut,
  Scale,
  Search,
  ShieldCheck,
  SlidersHorizontal,
} from 'lucide-react';
import {
  assignUserRole,
  delegateUserPermissions,
  fetchAdminAuditLogs,
  fetchAdminRbacOverview,
  revokeUserAllSessions,
} from '../../api/dashboardApi';
import { extractApiError } from '../../api/client';
import { useAuth } from '../../contexts/AuthContext';
import type { AuditLogItem, RbacOverviewData, User, UserRole } from '../../types/auth';
import { formatDateTime } from '../../utils/validation';
import './AdminSecurityPage.css';

const ROLE_ORDER: UserRole[] = ['student', 'content_manager', 'instructor', 'admin', 'super_admin'];

export function AdminSecurityPage() {
  const { user: currentUser } = useAuth();
  const isSuperAdmin = currentUser?.role === 'super_admin';

  const [activeTab, setActiveTab] = useState<'audit' | 'rbac' | 'ownership'>('audit');

  const [logs, setLogs] = useState<AuditLogItem[]>([]);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [loadingLogs, setLoadingLogs] = useState(true);

  const [rbac, setRbac] = useState<RbacOverviewData | null>(null);
  const [loadingRbac, setLoadingRbac] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [busyUserId, setBusyUserId] = useState<string | null>(null);

  const [delegatingUser, setDelegatingUser] = useState<User | null>(null);
  const [grantedPerms, setGrantedPerms] = useState<string[]>([]);
  const [revokedPerms, setRevokedPerms] = useState<string[]>([]);

  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    (async () => {
      setLoadingLogs(true);
      setError(null);
      try {
        const res = await fetchAdminAuditLogs({ page, limit: 20 });
        if (active) {
          setLogs(res.logs);
          setTotalPages(res.meta.total_pages);
        }
      } catch (err) {
        if (active) setError(extractApiError(err, 'Unable to load audit logs.'));
      } finally {
        if (active) setLoadingLogs(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [page]);

  const loadRbac = useCallback(async () => {
    setLoadingRbac(true);
    setError(null);
    try {
      const data = await fetchAdminRbacOverview();
      setRbac(data);
    } catch (err) {
      setError(extractApiError(err, 'Unable to load RBAC governance overview.'));
    } finally {
      setLoadingRbac(false);
    }
  }, []);

  useEffect(() => {
    if ((activeTab === 'rbac' || activeTab === 'ownership') && !rbac) {
      loadRbac();
    }
  }, [activeTab, rbac, loadRbac]);

  const filteredUsers = useMemo(() => {
    if (!rbac) return [];
    const q = searchQuery.trim().toLowerCase();
    if (!q) return rbac.users;
    return rbac.users.filter(
      (u) =>
        u.full_name.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        u.role.toLowerCase().includes(q),
    );
  }, [rbac, searchQuery]);

  const handleRoleChange = async (userId: string, newRole: UserRole) => {
    if (!isSuperAdmin) return;
    setBusyUserId(userId);
    setError(null);
    setFeedback(null);
    try {
      const updated = await assignUserRole(userId, newRole);
      setFeedback(
        `Role updated to ${rbac?.role_labels[newRole] || newRole} for ${updated.email}. Active sessions revoked.`,
      );
      await loadRbac();
    } catch (err) {
      setError(extractApiError(err, 'Unable to assign role.'));
    } finally {
      setBusyUserId(null);
    }
  };

  const openDelegationDrawer = (acct: User) => {
    if (delegatingUser?.id === acct.id) {
      setDelegatingUser(null);
      return;
    }
    setDelegatingUser(acct);
    setGrantedPerms(acct.custom_permissions || []);
    setRevokedPerms(acct.revoked_permissions || []);
    setFeedback(null);
    setError(null);
  };

  const togglePermissionOverride = (permKey: string) => {
    if (!delegatingUser || !rbac) return;
    const roleDefaults = rbac.role_permissions[delegatingUser.role] || [];
    const inheritedByRole = roleDefaults.includes(permKey);

    if (inheritedByRole) {
      // Toggle in revoked_permissions
      setRevokedPerms((prev) =>
        prev.includes(permKey) ? prev.filter((p) => p !== permKey) : [...prev, permKey],
      );
    } else {
      // Toggle in custom granted_permissions
      setGrantedPerms((prev) =>
        prev.includes(permKey) ? prev.filter((p) => p !== permKey) : [...prev, permKey],
      );
    }
  };

  const handleSaveDelegation = async () => {
    if (!delegatingUser) return;
    setBusyUserId(delegatingUser.id);
    setError(null);
    setFeedback(null);
    try {
      const updated = await delegateUserPermissions(delegatingUser.id, {
        custom_permissions: grantedPerms,
        revoked_permissions: revokedPerms,
      });
      setFeedback(`Updated split-access permissions for ${updated.email}.`);
      setDelegatingUser(null);
      await loadRbac();
    } catch (err) {
      setError(extractApiError(err, 'Unable to update delegated permissions.'));
    } finally {
      setBusyUserId(null);
    }
  };

  const handleRevokeUserSessions = async (userId: string, email: string) => {
    setBusyUserId(userId);
    setError(null);
    setFeedback(null);
    try {
      const res = await revokeUserAllSessions(userId);
      setFeedback(`Revoked ${res.revoked_count} active session(s) for ${email}.`);
      await loadRbac();
    } catch (err) {
      setError(extractApiError(err, 'Unable to revoke user sessions.'));
    } finally {
      setBusyUserId(null);
    }
  };

  return (
    <div className="space-y-6">
      <section className="enterprise-hero-gradient rounded-2xl p-6 sm:p-7 flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="text-xs font-semibold mb-1.5 ui-text-cyan">
            Security Operations · Split RBAC, Ownership & Compliance
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-balance">
            Enterprise RBAC & Governance
          </h1>
          <p className="text-sm mt-1 ui-text-secondary">
            Split access delegation, content manager ownership matrix, copyright attestation, and JWT audit logs.
          </p>
        </div>

        <div className="admin-security__tabs flex flex-wrap items-center gap-1 p-1 rounded-xl shrink-0">
          <button
            type="button"
            onClick={() => setActiveTab('audit')}
            className={`admin-security__tab px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              activeTab === 'audit' ? 'admin-security__tab--active' : ''
            }`}
          >
            Audit Logs
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('rbac')}
            className={`admin-security__tab px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              activeTab === 'rbac' ? 'admin-security__tab--active' : ''
            }`}
          >
            Split RBAC & Delegation
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('ownership')}
            className={`admin-security__tab px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              activeTab === 'ownership' ? 'admin-security__tab--active' : ''
            }`}
          >
            Ownership & Copyright
          </button>
        </div>
      </section>

      {error && (
        <div
          role="alert"
          className="p-4 rounded-xl border border-red-300 bg-red-50 text-red-900 dark:bg-red-950/40 dark:border-red-900 dark:text-red-200 text-sm flex items-center gap-2"
        >
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {feedback && (
        <div className="p-4 rounded-xl border border-emerald-300 bg-emerald-50 text-emerald-900 dark:bg-emerald-950/40 dark:border-emerald-900 dark:text-emerald-200 text-sm flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{feedback}</span>
        </div>
      )}

      {activeTab === 'audit' ? (
        <div className="surface-card rounded-2xl overflow-hidden">
          {loadingLogs ? (
            <div className="p-8 text-sm ui-text-muted">Loading audit logs...</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="ui-table-head">
                    <th className="py-3 px-5 font-semibold">Action</th>
                    <th className="py-3 px-4 font-semibold">Actor Email</th>
                    <th className="py-3 px-4 font-semibold">Role</th>
                    <th className="py-3 px-4 font-semibold">Outcome</th>
                    <th className="py-3 px-5 font-semibold text-right">Timestamp</th>
                  </tr>
                </thead>
                <tbody>
                  {logs.map((log) => (
                    <tr key={log._id} className="ui-row-divider">
                      <td className="py-2.5 px-5 font-mono-tabular font-medium">{log.action}</td>
                      <td className="py-2.5 px-4">{log.actor_email || 'Anonymous'}</td>
                      <td className="py-2.5 px-4">{log.actor_role || '-'}</td>
                      <td className="py-2.5 px-4">{log.status}</td>
                      <td className="py-2.5 px-5 text-right font-mono-tabular ui-text-muted">
                        {formatDateTime(log.created_at)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {totalPages > 1 && (
            <div className="admin-security__pagination px-5 py-3 flex items-center justify-between text-xs">
              <span className="ui-text-muted">
                Page {page} of {totalPages}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => p - 1)}
                  className="ui-btn-outline px-3 py-1.5 rounded-lg disabled:opacity-40 cursor-pointer"
                >
                  Previous
                </button>
                <button
                  type="button"
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => p + 1)}
                  className="ui-btn-outline px-3 py-1.5 rounded-lg disabled:opacity-40 cursor-pointer"
                >
                  Next
                </button>
              </div>
            </div>
          )}
        </div>
      ) : activeTab === 'rbac' ? (
        <div className="space-y-6">
          {loadingRbac && !rbac ? (
            <div className="surface-card rounded-2xl p-8 text-sm ui-text-muted">
              Loading enterprise RBAC policy matrix...
            </div>
          ) : rbac ? (
            <>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-4">
                {ROLE_ORDER.map((roleKey) => {
                  const perms = rbac.role_permissions[roleKey] || [];
                  const count = rbac.role_counts[roleKey] ?? 0;
                  return (
                    <div key={roleKey} className="surface-card rounded-2xl p-4 space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <KeyRound className="w-4 h-4 shrink-0 ui-text-accent" />
                          <span className="text-xs font-bold truncate">
                            {rbac.role_labels[roleKey] || roleKey}
                          </span>
                        </div>
                        <span className="font-mono-tabular text-sm font-bold shrink-0">{count}</span>
                      </div>
                      <div className="text-[11px] ui-text-muted">
                        {perms.length} base permissions
                      </div>
                      <ul className="text-[11px] space-y-1 font-mono-tabular ui-text-secondary">
                        {perms.slice(0, 5).map((p) => (
                          <li key={p} className="truncate">
                            · {p}
                          </li>
                        ))}
                        {perms.length > 5 && (
                          <li className="ui-text-muted">+ {perms.length - 5} more</li>
                        )}
                      </ul>
                    </div>
                  );
                })}
              </div>

              <div className="surface-card rounded-2xl overflow-hidden">
                <div className="admin-security__rbac-header px-5 py-4 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-sm font-bold flex items-center gap-2">
                      <ShieldCheck className="w-4 h-4 ui-text-cyan" />
                      <span>Institutional Accounts & Split Access Delegation ({rbac.active_sessions_total} active sessions)</span>
                    </h2>
                    <p className="text-xs mt-0.5 ui-text-muted">
                      {isSuperAdmin
                        ? 'Super Administrator: assign roles, delegate split module permissions (courses/topics/quizzes/coding lab), or revoke sessions.'
                        : 'Session revocation is enabled; role and split-permission delegation require Super Administrator clearance.'}
                    </p>
                  </div>
                  <div className="relative w-full sm:w-64">
                    <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 ui-text-muted pointer-events-none" />
                    <input
                      type="search"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Filter by name, email, or role..."
                      aria-label="Filter institutional users"
                      className="ui-field w-full pl-8 pr-3 py-1.5 text-xs rounded-lg outline-none"
                    />
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="ui-table-head">
                        <th className="py-3 px-5 font-semibold">Account</th>
                        <th className="py-3 px-4 font-semibold">Institutional Role</th>
                        <th className="py-3 px-4 font-semibold text-right">Sessions</th>
                        <th className="py-3 px-4 font-semibold">Split Overrides</th>
                        <th className="py-3 px-5 font-semibold text-right">Governance Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredUsers.map((acct) => {
                        const isSelf = acct.id === currentUser?.id;
                        const activeCount = acct.active_sessions ?? 0;
                        const customCount = acct.custom_permissions?.length || 0;
                        const revokedCount = acct.revoked_permissions?.length || 0;
                        return (
                          <tr key={acct.id} className="ui-row-divider">
                            <td className="py-3 px-5">
                              <div className="font-semibold">
                                {acct.full_name} {isSelf ? '(You)' : ''}
                              </div>
                              <div className="text-[11px] ui-text-muted">{acct.email}</div>
                            </td>
                            <td className="py-3 px-4">
                              {isSuperAdmin && !isSelf ? (
                                <select
                                  aria-label={`Assign role for ${acct.email}`}
                                  value={acct.role}
                                  disabled={busyUserId === acct.id}
                                  onChange={(e) => handleRoleChange(acct.id, e.target.value as UserRole)}
                                  className="ui-field px-2.5 py-1.5 rounded-lg text-xs font-semibold outline-none cursor-pointer"
                                >
                                  {ROLE_ORDER.map((rk) => (
                                    <option key={rk} value={rk}>
                                      {rbac.role_labels[rk] || rk}
                                    </option>
                                  ))}
                                </select>
                              ) : (
                                <span className="font-semibold">{rbac.role_labels[acct.role] || acct.role}</span>
                              )}
                            </td>
                            <td className="py-3 px-4 text-right font-mono-tabular font-semibold">
                              {activeCount}
                            </td>
                            <td className="py-3 px-4 font-mono-tabular text-[11px] ui-text-muted">
                              +{customCount} / -{revokedCount}
                            </td>
                            <td className="py-3 px-5 text-right whitespace-nowrap">
                              <div className="inline-flex items-center gap-2">
                                {isSuperAdmin && !isSelf && acct.role !== 'student' && (
                                  <button
                                    type="button"
                                    onClick={() => openDelegationDrawer(acct)}
                                    className="ui-btn-outline px-2.5 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                                  >
                                    <SlidersHorizontal className="w-3.5 h-3.5" />
                                    <span>Split Access</span>
                                  </button>
                                )}
                                <button
                                  type="button"
                                  disabled={
                                    busyUserId === acct.id ||
                                    activeCount === 0 ||
                                    (acct.role === 'super_admin' && !isSuperAdmin)
                                  }
                                  onClick={() => handleRevokeUserSessions(acct.id, acct.email)}
                                  className="ui-btn-outline px-2.5 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40 whitespace-nowrap"
                                >
                                  <LogOut className="w-3.5 h-3.5" />
                                  <span>Revoke</span>
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {delegatingUser && rbac.permission_groups && (
                  <div className="admin-security__perm-drawer p-5 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <h3 className="text-sm font-bold">
                          Split Module Access for {delegatingUser.full_name} ({delegatingUser.email})
                        </h3>
                        <p className="text-xs ui-text-muted">
                          Fine-tune module management boundaries independently of base role defaults.
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setDelegatingUser(null)}
                          className="ui-btn-outline px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          disabled={busyUserId === delegatingUser.id}
                          onClick={handleSaveDelegation}
                          className="gradient-accent-btn px-3.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer"
                        >
                          Save Split Access
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                      {rbac.permission_groups.map((grp) => (
                        <div key={grp.group} className="admin-security__perm-item rounded-xl p-3 space-y-2">
                          <div className="text-xs font-bold ui-text-cyan">{grp.group}</div>
                          <div className="space-y-1.5">
                            {grp.permissions.map((perm) => {
                              const roleDefaults = rbac.role_permissions[delegatingUser.role] || [];
                              const inherited = roleDefaults.includes(perm.key);
                              const effective = inherited
                                ? !revokedPerms.includes(perm.key)
                                : grantedPerms.includes(perm.key);
                              return (
                                <label
                                  key={perm.key}
                                  className="flex items-center justify-between gap-2 text-xs cursor-pointer"
                                >
                                  <span className="truncate">{perm.label}</span>
                                  <input
                                    type="checkbox"
                                    checked={effective}
                                    onChange={() => togglePermissionOverride(perm.key)}
                                    className="accent-blue-600 shrink-0"
                                  />
                                </label>
                              );
                            })}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </>
          ) : null}
        </div>
      ) : (
        <div className="space-y-6">
          <div className="surface-card rounded-2xl p-6 space-y-2">
            <div className="flex items-center gap-2 text-sm font-bold">
              <Scale className="w-4 h-4 ui-text-cyan" />
              <span>Copyright, Intellectual Property & Legal Compliance Policy</span>
            </div>
            <p className="text-xs ui-text-secondary">
              All curriculum modules, topic quizzes, and coding/SQL labs enforce named Manager Ownership, copyright holder attribution,
              originality attestation, and DPDP / GDPR / FERPA camera + microphone consent logging before any proctored session begins.
            </p>
          </div>

          <div className="surface-card rounded-2xl overflow-hidden">
            {loadingRbac && !rbac ? (
              <div className="p-8 text-sm ui-text-muted">Loading ownership & copyright matrix...</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="ui-table-head">
                      <th className="py-3 px-5 font-semibold">Module Type</th>
                      <th className="py-3 px-4 font-semibold">Title</th>
                      <th className="py-3 px-4 font-semibold">Responsible Manager</th>
                      <th className="py-3 px-4 font-semibold">Copyright Holder & License</th>
                      <th className="py-3 px-5 font-semibold text-right">IP Attestation</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(rbac?.ownership_summary || []).map((item) => (
                      <tr key={`${item.entity_type}-${item.id}`} className="ui-row-divider">
                        <td className="py-2.5 px-5 font-mono-tabular font-semibold">{item.entity_type}</td>
                        <td className="py-2.5 px-4 font-medium">{item.title}</td>
                        <td className="py-2.5 px-4">
                          <div>{item.manager_name}</div>
                          {item.manager_email && (
                            <div className="text-[11px] ui-text-muted">{item.manager_email}</div>
                          )}
                        </td>
                        <td className="py-2.5 px-4 ui-text-secondary">
                          © {item.copyright_owner} · {item.license_type}
                        </td>
                        <td className="py-2.5 px-5 text-right font-semibold">
                          {item.originality_attested ? (
                            <span className="text-emerald-600 dark:text-emerald-400">Verified</span>
                          ) : (
                            <span className="text-amber-600 dark:text-amber-400">Pending</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
