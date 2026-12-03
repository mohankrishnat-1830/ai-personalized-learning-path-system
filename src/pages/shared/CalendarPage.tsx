import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  ArrowUpRight,
  CalendarDays,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Circle,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import {
  createCalendarEvent,
  deleteCalendarEvent,
  fetchUnifiedCalendar,
  updateCalendarEvent,
} from '../../api/calendarApi';
import { extractApiError } from '../../api/client';
import type { CalendarEventItem } from '../../types/platform';
import {
  buildCalendarMonthGrid,
  buildCalendarWeekDates,
  groupEventsByDate,
  toIsoDateStr,
} from '../../utils/mailAndCalendar';
import './CalendarPage.css';

type CalendarViewMode = 'month' | 'week' | 'agenda';

const CATEGORY_FILTERS = [
  { id: 'all', label: 'All Tracks' },
  { id: 'study', label: 'Study' },
  { id: 'assessment', label: 'Assessments' },
  { id: 'revision', label: 'ML Revisions' },
  { id: 'group_session', label: 'Cohorts' },
  { id: 'event', label: 'Campus Events' },
  { id: 'milestone', label: 'Milestones' },
];

const WEEKDAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export function CalendarPage() {
  const { user } = useAuth();
  const isStaff = user?.role !== 'student';

  const now = useMemo(() => new Date(), []);
  const [cursorYear, setCursorYear] = useState(now.getFullYear());
  const [cursorMonth, setCursorMonth] = useState(now.getMonth());
  const [selectedDate, setSelectedDate] = useState(toIsoDateStr(now));
  const [viewMode, setViewMode] = useState<CalendarViewMode>('month');
  const [categoryFilter, setCategoryFilter] = useState('all');

  const [events, setEvents] = useState<CalendarEventItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Add event modal
  const [modalOpen, setModalOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [startDate, setStartDate] = useState(toIsoDateStr(now));
  const [timeLabel, setTimeLabel] = useState('10:00 AM');
  const [category, setCategory] = useState('milestone');
  const [description, setDescription] = useState('');
  const [scope, setScope] = useState<'personal' | 'cohort' | 'institution'>(isStaff ? 'institution' : 'personal');
  const [notifyStudents, setNotifyStudents] = useState(true);
  const [saving, setSaving] = useState(false);

  const loadCalendar = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetchUnifiedCalendar();
      setEvents(res.events);
    } catch (err) {
      setError(extractApiError(err, 'Unable to load unified calendar.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadCalendar();
  }, [loadCalendar]);

  const filteredEvents = useMemo(() => {
    if (categoryFilter === 'all') return events;
    return events.filter((ev) => ev.category === categoryFilter);
  }, [events, categoryFilter]);

  const eventsByDate = useMemo(() => groupEventsByDate(filteredEvents), [filteredEvents]);
  const monthGrid = useMemo(
    () => buildCalendarMonthGrid(cursorYear, cursorMonth),
    [cursorYear, cursorMonth],
  );
  const weekDates = useMemo(() => buildCalendarWeekDates(selectedDate), [selectedDate]);
  const selectedDayEvents = eventsByDate[selectedDate] || [];

  const monthTitle = useMemo(() => {
    const dt = new Date(cursorYear, cursorMonth, 1);
    return dt.toLocaleDateString([], { month: 'long', year: 'numeric' });
  }, [cursorYear, cursorMonth]);

  const stepMonth = (delta: number) => {
    const next = new Date(cursorYear, cursorMonth + delta, 1);
    setCursorYear(next.getFullYear());
    setCursorMonth(next.getMonth());
  };

  const handleOpenModal = (datePreset?: string) => {
    setStartDate(datePreset || selectedDate);
    setTitle('');
    setDescription('');
    setTimeLabel('10:00 AM');
    setCategory('milestone');
    setScope(isStaff ? 'institution' : 'personal');
    setModalOpen(true);
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (title.trim().length < 2) return;
    setSaving(true);
    setError(null);
    try {
      const created = await createCalendarEvent({
        title: title.trim(),
        description: description.trim(),
        start_date: startDate,
        time_label: timeLabel.trim() || '10:00 AM',
        category,
        scope: isStaff ? scope : 'personal',
        notify_students: isStaff ? notifyStudents : false,
      });
      setEvents((prev) => [...prev, created]);
      setSelectedDate(created.start_date);
      setModalOpen(false);
    } catch (err) {
      setError(extractApiError(err, 'Failed to create calendar item.'));
    } finally {
      setSaving(false);
    }
  };

  const handleToggleComplete = async (item: CalendarEventItem) => {
    if (item.source_type !== 'calendar' && item.source_type !== 'study_schedule') return;
    const nextState = !item.completed;
    try {
      await updateCalendarEvent(item.raw_id, item.source_type, { completed: nextState });
      setEvents((prev) =>
        prev.map((ev) => (ev.id === item.id ? { ...ev, completed: nextState } : ev)),
      );
    } catch (err) {
      setError(extractApiError(err, 'Unable to update schedule completion.'));
    }
  };

  const handleDelete = async (item: CalendarEventItem) => {
    if (item.source_type !== 'calendar' || !item.editable) return;
    try {
      await deleteCalendarEvent(item.raw_id);
      setEvents((prev) => prev.filter((ev) => ev.id !== item.id));
    } catch (err) {
      setError(extractApiError(err, 'Unable to remove calendar entry.'));
    }
  };

  const categoryClass = (cat: string, completed: boolean) => {
    const base =
      cat === 'assessment' || cat === 'deadline'
        ? 'cal-item-bar--assessment'
        : cat === 'revision'
          ? 'cal-item-bar--revision'
          : cat === 'event'
            ? 'cal-item-bar--event'
            : cat === 'group_session'
              ? 'cal-item-bar--group_session'
              : '';
    return `cal-item-bar ${base} ${completed ? 'cal-item-bar--completed' : ''}`;
  };

  return (
    <div className="space-y-6">
      <section className="enterprise-hero-gradient rounded-2xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="text-xs font-semibold mb-1 ui-text-cyan">
            Unified Academic Schedule · Assessments, ML Revisions, Cohorts &amp; Events
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold">Enterprise Academic Calendar</h1>
          <p className="text-sm mt-1 ui-text-secondary">
            Track study blocks, cohort group sessions, institutional milestones, and ML priority revision deadlines.
          </p>
        </div>

        <button
          type="button"
          onClick={() => handleOpenModal(selectedDate)}
          className="gradient-accent-btn px-4 py-2.5 rounded-xl text-xs font-semibold flex items-center gap-2 cursor-pointer whitespace-nowrap shrink-0 self-start sm:self-auto"
        >
          <Plus className="w-4 h-4" />
          <span>Schedule Event</span>
        </button>
      </section>

      {error && (
        <div
          role="alert"
          className="p-3.5 rounded-xl flex items-center gap-2 text-xs border border-red-700/60 bg-red-950/40 text-red-200"
        >
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Controls Bar */}
      <div className="surface-card rounded-2xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => stepMonth(-1)}
            aria-label="Previous month"
            className="ui-btn-outline p-2 rounded-lg cursor-pointer"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <div className="font-display text-base font-bold min-w-[155px] text-center">{monthTitle}</div>
          <button
            type="button"
            onClick={() => stepMonth(1)}
            aria-label="Next month"
            className="ui-btn-outline p-2 rounded-lg cursor-pointer"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => {
              const today = new Date();
              setCursorYear(today.getFullYear());
              setCursorMonth(today.getMonth());
              setSelectedDate(toIsoDateStr(today));
            }}
            className="ui-btn-outline px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ml-1"
          >
            Today
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 p-1 rounded-lg surface-subtle">
            {(['month', 'week', 'agenda'] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setViewMode(m)}
                className={`cal-view-tab px-3 py-1.5 text-xs font-semibold rounded-md capitalize cursor-pointer ${
                  viewMode === m ? 'cal-view-tab--active' : ''
                }`}
              >
                {m}
              </button>
            ))}
          </div>

          <select
            aria-label="Filter calendar category"
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="ui-field px-3 py-1.5 text-xs rounded-lg outline-none"
          >
            {CATEGORY_FILTERS.map((cf) => (
              <option key={cf.id} value={cf.id}>
                {cf.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        {/* Main Calendar Canvas */}
        <section className="xl:col-span-8 surface-card rounded-2xl overflow-hidden">
          {loading ? (
            <div className="p-8 text-xs ui-text-muted">Loading unified schedule...</div>
          ) : viewMode === 'month' ? (
            <div>
              <div className="cal-grid">
                {WEEKDAY_NAMES.map((day) => (
                  <div key={day} className="cal-weekday py-2 text-center text-[11px] font-semibold">
                    {day}
                  </div>
                ))}
                {monthGrid.map((cell) => {
                  const dayItems = eventsByDate[cell.dateStr] || [];
                  const isSelected = cell.dateStr === selectedDate;
                  return (
                    <button
                      key={cell.dateStr}
                      type="button"
                      onClick={() => setSelectedDate(cell.dateStr)}
                      className={`cal-cell p-2 text-left flex flex-col justify-start gap-1 cursor-pointer ${
                        cell.inCurrentMonth ? '' : 'cal-cell--muted'
                      } ${isSelected ? 'cal-cell--selected' : ''}`}
                    >
                      <div className="flex items-center justify-between w-full">
                        <span
                          className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-mono-tabular font-semibold ${
                            cell.isToday ? 'cal-day-num--today' : ''
                          }`}
                        >
                          {cell.dayNum}
                        </span>
                        {dayItems.length > 0 && (
                          <span className="text-[10px] font-mono-tabular ui-text-muted">
                            {dayItems.length}
                          </span>
                        )}
                      </div>
                      <div className="space-y-1 w-full overflow-hidden">
                        {dayItems.slice(0, 2).map((item) => (
                          <div
                            key={item.id}
                            className={`${categoryClass(item.category, item.completed)} px-1.5 py-0.5 rounded text-[10px] font-medium truncate`}
                          >
                            {item.title}
                          </div>
                        ))}
                        {dayItems.length > 2 && (
                          <div className="text-[10px] ui-text-accent font-semibold">
                            +{dayItems.length - 2} more
                          </div>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          ) : viewMode === 'week' ? (
            <div className="p-4 grid grid-cols-1 sm:grid-cols-7 gap-3">
              {weekDates.map((dStr) => {
                const items = eventsByDate[dStr] || [];
                const active = dStr === selectedDate;
                return (
                  <div
                    key={dStr}
                    onClick={() => setSelectedDate(dStr)}
                    className={`surface-subtle rounded-xl p-3 space-y-2 cursor-pointer ${
                      active ? 'ring-1 ring-[var(--accent-primary)]' : ''
                    }`}
                  >
                    <div className="text-xs font-mono-tabular font-bold">{dStr}</div>
                    {items.length > 0 ? (
                      items.map((item) => (
                        <div
                          key={item.id}
                          className={`${categoryClass(item.category, item.completed)} p-2 rounded-lg text-[11px] space-y-0.5`}
                        >
                          <div className="font-semibold truncate">{item.title}</div>
                          <div className="text-[10px] ui-text-muted">{item.time_label}</div>
                        </div>
                      ))
                    ) : (
                      <div className="text-[11px] ui-text-muted">No items</div>
                    )}
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="divide-y max-h-[560px] overflow-y-auto">
              {filteredEvents.length > 0 ? (
                filteredEvents.map((item) => (
                  <div
                    key={item.id}
                    onClick={() => setSelectedDate(item.start_date)}
                    className="p-4 flex items-center justify-between gap-4 hover:bg-[var(--surface-subtle)] cursor-pointer"
                  >
                    <div className="min-w-0">
                      <div className="text-[11px] font-mono-tabular ui-text-muted">
                        {item.start_date} · {item.time_label} · {item.category.replace('_', ' ')}
                      </div>
                      <div className="text-sm font-semibold truncate">{item.title}</div>
                      {item.description && (
                        <p className="text-xs ui-text-secondary truncate">{item.description}</p>
                      )}
                    </div>
                    <Link
                      to={item.link}
                      onClick={(e) => e.stopPropagation()}
                      className="ui-btn-outline px-2.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1 shrink-0"
                    >
                      <span>Open</span>
                      <ArrowUpRight className="w-3 h-3" />
                    </Link>
                  </div>
                ))
              ) : (
                <div className="p-8 text-center text-xs ui-text-muted">No scheduled events in this filter.</div>
              )}
            </div>
          )}
        </section>

        {/* Right Selected Day Agenda Drawer */}
        <aside className="xl:col-span-4 surface-card rounded-2xl p-5 flex flex-col justify-between gap-4">
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-[var(--border-hairline)]">
              <div className="flex items-center gap-2">
                <CalendarDays className="w-4 h-4 ui-text-accent" />
                <div>
                  <h2 className="font-display text-base font-bold font-mono-tabular">{selectedDate}</h2>
                  <p className="text-[11px] ui-text-muted">
                    {selectedDayEvents.length} scheduled item(s)
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => handleOpenModal(selectedDate)}
                className="ui-btn-outline px-2.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add</span>
              </button>
            </div>

            {selectedDayEvents.length > 0 ? (
              <div className="space-y-3">
                {selectedDayEvents.map((item) => (
                  <div
                    key={item.id}
                    className={`${categoryClass(item.category, item.completed)} rounded-xl p-3.5 space-y-2`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-[11px] font-mono-tabular ui-text-muted">
                          {item.time_label} · {item.category.replace('_', ' ')} · {item.scope}
                        </div>
                        <div className="text-sm font-semibold">{item.title}</div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        {(item.source_type === 'calendar' || item.source_type === 'study_schedule') && (
                          <button
                            type="button"
                            onClick={() => handleToggleComplete(item)}
                            title={item.completed ? 'Mark incomplete' : 'Mark completed'}
                            className="p-1 ui-text-cyan cursor-pointer"
                          >
                            {item.completed ? (
                              <CheckCircle2 className="w-4 h-4" />
                            ) : (
                              <Circle className="w-4 h-4" />
                            )}
                          </button>
                        )}
                        {item.source_type === 'calendar' && item.editable && (
                          <button
                            type="button"
                            onClick={() => handleDelete(item)}
                            title="Delete event"
                            className="p-1 text-red-400 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>

                    {item.description && <p className="text-xs ui-text-secondary">{item.description}</p>}

                    <div className="flex items-center justify-between text-[11px] pt-1">
                      <span className="ui-text-muted">By {item.created_by_name || 'Platform'}</span>
                      <Link to={item.link} className="font-semibold ui-text-accent hover:underline flex items-center gap-1">
                        <span>Go to module</span>
                        <ArrowUpRight className="w-3 h-3" />
                      </Link>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="py-10 text-center space-y-2">
                <CalendarDays className="w-7 h-7 mx-auto ui-text-muted" />
                <p className="text-xs ui-text-muted">
                  Nothing scheduled on {selectedDate}. Click Add to block focused study or schedule a milestone.
                </p>
              </div>
            )}
          </div>
        </aside>
      </div>

      {/* Create Calendar Event Modal */}
      {modalOpen && (
        <div
          className="cal-modal-backdrop fixed inset-0 z-50 flex items-center justify-center p-4"
          onClick={() => setModalOpen(false)}
        >
          <div
            className="surface-card rounded-2xl w-full max-w-lg overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-3.5 flex items-center justify-between border-b border-[var(--border-hairline)]">
              <h2 className="font-display text-sm font-bold">Schedule Calendar Event</h2>
              <button type="button" onClick={() => setModalOpen(false)} className="ui-text-muted cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreate} className="p-5 space-y-3.5">
              <div>
                <label className="block text-xs font-semibold mb-1 ui-text-secondary">Title</label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g., DBMS B+Tree Lab Submission or DSA Mock Review"
                  className="ui-field w-full px-3 py-2 text-sm rounded-lg outline-none"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold mb-1 ui-text-secondary">Date</label>
                  <input
                    type="date"
                    required
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    className="ui-field w-full px-3 py-2 text-sm rounded-lg outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1 ui-text-secondary">Time Label</label>
                  <input
                    type="text"
                    value={timeLabel}
                    onChange={(e) => setTimeLabel(e.target.value)}
                    placeholder="10:00 AM"
                    className="ui-field w-full px-3 py-2 text-sm rounded-lg outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold mb-1 ui-text-secondary">Category</label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="ui-field w-full px-3 py-2 text-sm rounded-lg outline-none"
                  >
                    <option value="milestone">Milestone</option>
                    <option value="study">Study Block</option>
                    <option value="assessment">Assessment / Quiz</option>
                    <option value="deadline">Deadline</option>
                    <option value="event">Institutional Event</option>
                  </select>
                </div>

                {isStaff && (
                  <div>
                    <label className="block text-xs font-semibold mb-1 ui-text-secondary">Visibility Scope</label>
                    <select
                      value={scope}
                      onChange={(e) => setScope(e.target.value as 'personal' | 'cohort' | 'institution')}
                      className="ui-field w-full px-3 py-2 text-sm rounded-lg outline-none"
                    >
                      <option value="institution">Entire Institution</option>
                      <option value="cohort">Cohort Broadcast</option>
                      <option value="personal">Personal Only</option>
                    </select>
                  </div>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold mb-1 ui-text-secondary">Notes / Agenda</label>
                <textarea
                  rows={3}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Optional agenda, meeting context, or prep instructions..."
                  className="ui-field w-full p-3 text-sm rounded-xl outline-none"
                />
              </div>

              {isStaff && scope !== 'personal' && (
                <label className="flex items-center gap-2 text-xs ui-text-secondary cursor-pointer">
                  <input
                    type="checkbox"
                    checked={notifyStudents}
                    onChange={(e) => setNotifyStudents(e.target.checked)}
                  />
                  <span>Broadcast calendar notification alert to active students</span>
                </label>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="ui-btn-outline px-4 py-2 rounded-lg text-xs font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="gradient-accent-btn px-4 py-2 rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-60"
                >
                  {saving ? 'Saving...' : 'Save to Calendar'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
