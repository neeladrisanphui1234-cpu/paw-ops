import React, { useCallback, useEffect, useState } from 'react';
import {
  Calendar,
  CalendarPlus,
  ExternalLink,
  Loader2,
  RefreshCw,
  Trash2,
  Clock,
  MapPin,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import {
  createCalendarEvent,
  deleteCalendarEvent,
  listUpcomingCalendarEvents,
  WorkspaceTokenExpiredError,
  type CalendarEventItem,
} from '../../services/googleWorkspace';
import BottomSheet from '../ui/BottomSheet';

export interface CalendarEventDraft {
  summary: string;
  date: string;
  startTime: string;
  durationMins: number;
  location: string;
  attendeeEmail: string;
  description: string;
}

interface GoogleCalendarCardProps {
  externalDraft: CalendarEventDraft | null;
  onClearExternalDraft: () => void;
}

function localTodayStr(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function formatEventRange(ev: CalendarEventItem): string {
  const startRaw = ev.start?.dateTime || ev.start?.date;
  if (!startRaw) return 'Scheduled';
  if (!ev.start?.dateTime) {
    return `${startRaw} · All day`;
  }
  const start = new Date(startRaw);
  const end = ev.end?.dateTime ? new Date(ev.end.dateTime) : null;
  const datePart = start.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' });
  const startTime = start.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  const endTime = end ? end.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '';
  return endTime ? `${datePart} · ${startTime}–${endTime}` : `${datePart} · ${startTime}`;
}

export default function GoogleCalendarCard({
  externalDraft,
  onClearExternalDraft,
}: GoogleCalendarCardProps) {
  const { workspaceToken, signInWithGoogleAccount, invalidateWorkspaceToken, addToast } = useApp();

  const [events, setEvents] = useState<CalendarEventItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  // Create confirmation modal state
  const [createOpen, setCreateOpen] = useState(false);
  const [summary, setSummary] = useState('');
  const [date, setDate] = useState(localTodayStr);
  const [startTime, setStartTime] = useState('16:00');
  const [durationMins, setDurationMins] = useState(45);
  const [location, setLocation] = useState('PawOps Cat Boarding & Retail Floor');
  const [attendeeEmail, setAttendeeEmail] = useState('');
  const [description, setDescription] = useState('');
  const [saving, setSaving] = useState(false);

  // Delete confirmation modal state
  const [pendingDelete, setPendingDelete] = useState<CalendarEventItem | null>(null);
  const [deleting, setDeleting] = useState(false);

  const loadEvents = useCallback(
    async (tokenOverride?: string) => {
      const token = tokenOverride || workspaceToken;
      if (!token) return;
      setLoading(true);
      setError('');
      try {
        const items = await listUpcomingCalendarEvents(token, 10);
        setEvents(items);
      } catch (err) {
        if (err instanceof WorkspaceTokenExpiredError) {
          invalidateWorkspaceToken();
        }
        setError(err instanceof Error ? err.message : 'Unable to load Google Calendar events.');
      } finally {
        setLoading(false);
      }
    },
    [workspaceToken, invalidateWorkspaceToken]
  );

  useEffect(() => {
    if (workspaceToken) {
      void loadEvents(workspaceToken);
    } else {
      setEvents([]);
      setError('');
    }
  }, [workspaceToken, loadEvents]);

  useEffect(() => {
    if (!externalDraft) return;
    setSummary(externalDraft.summary);
    setDate(externalDraft.date || localTodayStr());
    setStartTime(externalDraft.startTime || '16:00');
    setDurationMins(externalDraft.durationMins || 45);
    setLocation(externalDraft.location || 'PawOps Cat Boarding & Retail Floor');
    setAttendeeEmail(externalDraft.attendeeEmail || '');
    setDescription(externalDraft.description || '');
    setCreateOpen(true);
    onClearExternalDraft();
  }, [externalDraft, onClearExternalDraft]);

  const openBlankEventModal = () => {
    setSummary('');
    setDate(localTodayStr());
    setStartTime('16:00');
    setDurationMins(45);
    setLocation('PawOps Cat Boarding & Retail Floor');
    setAttendeeEmail('');
    setDescription('');
    setCreateOpen(true);
  };

  const handleConfirmCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!summary.trim() || saving) return;

    let token = workspaceToken;
    if (!token) {
      token = await signInWithGoogleAccount();
      if (!token) return;
    }

    const startDate = new Date(`${date}T${startTime}:00`);
    if (Number.isNaN(startDate.getTime())) {
      addToast('Please select a valid event date and start time.', 'error');
      return;
    }
    const endDate = new Date(startDate.getTime() + Math.max(15, durationMins) * 60 * 1000);

    setSaving(true);
    try {
      await createCalendarEvent(token, {
        summary: summary.trim(),
        description: description.trim(),
        location: location.trim(),
        startIso: startDate.toISOString(),
        endIso: endDate.toISOString(),
        attendeeEmail: attendeeEmail.trim() || undefined,
      });
      addToast(`Added "${summary.trim()}" to Google Calendar`);
      setCreateOpen(false);
      await loadEvents(token);
    } catch (err) {
      if (err instanceof WorkspaceTokenExpiredError) {
        invalidateWorkspaceToken();
      }
      addToast(err instanceof Error ? err.message : 'Could not create Calendar event', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!pendingDelete || deleting) return;
    let token = workspaceToken;
    if (!token) {
      token = await signInWithGoogleAccount();
      if (!token) return;
    }
    setDeleting(true);
    try {
      await deleteCalendarEvent(token, pendingDelete.id);
      addToast(`Removed "${pendingDelete.summary || 'event'}" from Google Calendar`, 'info');
      setEvents((prev) => prev.filter((item) => item.id !== pendingDelete.id));
      setPendingDelete(null);
    } catch (err) {
      if (err instanceof WorkspaceTokenExpiredError) {
        invalidateWorkspaceToken();
      }
      addToast(err instanceof Error ? err.message : 'Could not delete Calendar event', 'error');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <section className="bg-white dark:bg-[#161B22] rounded-2xl p-4 sm:p-5 border border-slate-200/80 dark:border-slate-800 shadow-[0_2px_10px_rgba(15,23,42,0.04)] dark:shadow-none space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-[#FC8019]/12 text-[#FC8019] flex items-center justify-center shrink-0">
            <Calendar className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <h3 className="text-sm font-extrabold text-slate-900 dark:text-white truncate">
              Google Calendar · Shifts &amp; Boarding Schedule
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              View upcoming primary calendar events or sync shift tasks and cat boarding pickups.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {workspaceToken && (
            <button
              type="button"
              onClick={() => void loadEvents()}
              disabled={loading}
              aria-label="Refresh Google Calendar events"
              className="min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-bold text-slate-700 dark:text-slate-200 hover:text-[#FC8019] spring-press disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
          )}
          <button
            type="button"
            onClick={openBlankEventModal}
            className="min-h-[38px] inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-[#FC8019] hover:bg-[#E56E0C] text-white text-xs font-bold whitespace-nowrap spring-press"
          >
            <CalendarPlus className="w-3.5 h-3.5" />
            Schedule Event
          </button>
        </div>
      </div>

      {!workspaceToken ? (
        <div className="rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200/80 dark:border-slate-800 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
            Connect your Google account to view upcoming shifts and boarding check-ins from Google
            Calendar, or add roster tasks directly to your calendar.
          </p>
          <button
            type="button"
            onClick={() => void signInWithGoogleAccount()}
            className="shrink-0 min-h-[40px] inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-600 text-slate-800 dark:text-white hover:border-[#FC8019] text-xs font-bold whitespace-nowrap shadow-xs spring-press"
          >
            <svg className="w-4 h-4 shrink-0" viewBox="0 0 48 48" aria-hidden="true">
              <path
                fill="#EA4335"
                d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
              />
              <path
                fill="#4285F4"
                d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
              />
              <path
                fill="#FBBC05"
                d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
              />
              <path
                fill="#34A853"
                d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
              />
            </svg>
            Sign in with Google
          </button>
        </div>
      ) : loading && events.length === 0 ? (
        <div className="flex items-center gap-2 text-xs font-semibold text-slate-500 dark:text-slate-400 py-3">
          <Loader2 className="w-4 h-4 animate-spin text-[#FC8019]" />
          Loading upcoming events from Google Calendar...
        </div>
      ) : error ? (
        <div className="rounded-xl bg-red-500/10 border border-red-500/20 p-3 text-xs font-semibold text-red-700 dark:text-red-300">
          {error}
        </div>
      ) : events.length === 0 ? (
        <div className="rounded-xl bg-slate-50 dark:bg-slate-900/60 p-4 text-xs text-slate-500 dark:text-slate-400">
          No upcoming events found on your primary Google Calendar. Use{' '}
          <span className="font-bold text-slate-700 dark:text-slate-200">Schedule Event</span> or
          click <span className="font-bold text-slate-700 dark:text-slate-200">Add to Cal</span> on
          any shift task below.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
          {events.map((ev) => (
            <div
              key={ev.id}
              className="rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200/70 dark:border-slate-800 px-3.5 py-2.5 flex items-start justify-between gap-2.5"
            >
              <div className="min-w-0 flex-1 space-y-1">
                <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
                  {ev.summary || '(Untitled Event)'}
                </p>
                <p className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 inline-flex items-center gap-1">
                  <Clock className="w-3 h-3 shrink-0 text-[#FC8019]" />
                  <span>{formatEventRange(ev)}</span>
                </p>
                {ev.location && (
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1 truncate">
                    <MapPin className="w-3 h-3 shrink-0" />
                    <span className="truncate">{ev.location}</span>
                  </p>
                )}
              </div>

              <div className="flex items-center gap-1 shrink-0">
                {ev.htmlLink && (
                  <a
                    href={ev.htmlLink}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={`Open ${ev.summary || 'event'} in Google Calendar`}
                    className="w-8 h-8 rounded-lg text-slate-400 hover:text-[#FC8019] hover:bg-slate-200/70 dark:hover:bg-slate-800 flex items-center justify-center spring-press"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => setPendingDelete(ev)}
                  aria-label={`Delete ${ev.summary || 'event'} from Google Calendar`}
                  className="w-8 h-8 rounded-lg text-slate-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-500/10 flex items-center justify-center spring-press"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Explicit Confirmation Modal for Creating a Google Calendar Event */}
      <BottomSheet
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Confirm Google Calendar Event"
        subtitle="Review event details before creating it on your primary Google Calendar"
      >
        <form onSubmit={handleConfirmCreate} className="space-y-3.5">
          <div>
            <label className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              Event Title
            </label>
            <input
              type="text"
              required
              maxLength={200}
              value={summary}
              onChange={(e) => setSummary(e.target.value)}
              placeholder="e.g., PawOps Boarding Check-In · Miso (Suite 1)"
              className="mt-1 w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm focus:outline-none focus:ring-2 focus:ring-[#FC8019]"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="text-xs font-semibold text-slate-500 dark:text-slate-400">Date</label>
              <input
                type="date"
                required
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="mt-1 w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm font-mono"
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                Start Time
              </label>
              <input
                type="time"
                required
                value={startTime}
                onChange={(e) => setStartTime(e.target.value)}
                className="mt-1 w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm font-mono"
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                Duration
              </label>
              <select
                value={durationMins}
                onChange={(e) => setDurationMins(Number(e.target.value))}
                className="mt-1 w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm"
              >
                <option value={30}>30 mins</option>
                <option value={45}>45 mins</option>
                <option value={60}>1 hour</option>
                <option value={120}>2 hours</option>
                <option value={240}>4-hour shift</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                Location
              </label>
              <input
                type="text"
                maxLength={200}
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                placeholder="PawOps Storefront"
                className="mt-1 w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm focus:outline-none focus:ring-2 focus:ring-[#FC8019]"
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                Invite Email (optional)
              </label>
              <input
                type="email"
                value={attendeeEmail}
                onChange={(e) => setAttendeeEmail(e.target.value)}
                placeholder="staff-or-parent@example.com"
                className="mt-1 w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm focus:outline-none focus:ring-2 focus:ring-[#FC8019]"
              />
            </div>
          </div>

          <div>
            <label className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              Notes / Care Details
            </label>
            <textarea
              rows={2}
              maxLength={2000}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Assigned staff, feeding instructions, or pickup notes..."
              className="mt-1 w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm focus:outline-none focus:ring-2 focus:ring-[#FC8019]"
            />
          </div>

          <div className="flex items-center gap-2 pt-1">
            <button
              type="button"
              onClick={() => setCreateOpen(false)}
              className="min-h-[44px] px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 spring-press"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving || !summary.trim()}
              className="flex-1 min-h-[44px] inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#FC8019] hover:bg-[#E56E0C] text-white text-xs font-bold spring-press disabled:opacity-55"
            >
              {saving ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <CalendarPlus className="w-4 h-4" />
              )}
              {saving ? 'Adding to Calendar...' : 'Confirm & Add to Calendar'}
            </button>
          </div>
        </form>
      </BottomSheet>

      {/* Explicit Confirmation Modal for Deleting a Google Calendar Event */}
      <BottomSheet
        open={Boolean(pendingDelete)}
        onClose={() => setPendingDelete(null)}
        title="Delete Calendar Event?"
        subtitle="This permanently removes the event from your primary Google Calendar"
        maxWidth="max-w-sm"
      >
        {pendingDelete && (
          <div className="space-y-4">
            <div className="rounded-xl bg-red-500/10 border border-red-500/25 p-3.5 space-y-1">
              <p className="text-sm font-bold text-slate-900 dark:text-white">
                {pendingDelete.summary || '(Untitled Event)'}
              </p>
              <p className="text-xs font-mono text-slate-600 dark:text-slate-300">
                {formatEventRange(pendingDelete)}
              </p>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setPendingDelete(null)}
                disabled={deleting}
                className="flex-1 min-h-[44px] px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 spring-press"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmDelete()}
                disabled={deleting}
                className="flex-1 min-h-[44px] inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold spring-press disabled:opacity-60"
              >
                {deleting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />}
                {deleting ? 'Deleting...' : 'Confirm Delete'}
              </button>
            </div>
          </div>
        )}
      </BottomSheet>
    </section>
  );
}
