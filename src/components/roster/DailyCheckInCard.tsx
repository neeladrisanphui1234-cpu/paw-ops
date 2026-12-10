import React, { useMemo, useState } from 'react';
import { Clock, LogIn, LogOut, StickyNote, CheckCircle2, ShieldCheck } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { formatEventStamp, getLocalDateString } from '../../utils/timeUtils';

export default function DailyCheckInCard() {
  const {
    data,
    isAdmin,
    staffName,
    getEffectiveEventMeta,
    clockInShift,
    clockOutShift,
  } = useApp();
  const [startNote, setStartNote] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const meta = getEffectiveEventMeta();
  const effectiveStaff = isAdmin ? meta.actorStaff : staffName;
  const today = getLocalDateString();

  const todaysCheckIns = useMemo(() => {
    const list = data?.checkins || [];
    return list.filter((c) => c.date === today || c.status === 'Clocked In');
  }, [data?.checkins, today]);

  const activeShiftForStaff = useMemo(() => {
    return todaysCheckIns.find(
      (c) =>
        c.status === 'Clocked In' &&
        (c.staffName.toLowerCase() === effectiveStaff.toLowerCase() ||
          c.staffName.split(' ')[0].toLowerCase() === effectiveStaff.split(' ')[0].toLowerCase())
    );
  }, [todaysCheckIns, effectiveStaff]);

  const handleClockIn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    const ok = await clockInShift(startNote, effectiveStaff);
    setSubmitting(false);
    if (ok) setStartNote('');
  };

  const handleClockOut = async (checkInId: string) => {
    if (submitting) return;
    setSubmitting(true);
    await clockOutShift(checkInId);
    setSubmitting(false);
  };

  const clockedInCount = todaysCheckIns.filter((c) => c.status === 'Clocked In').length;

  return (
    <section className="bg-white dark:bg-[#161B22] rounded-2xl p-4 sm:p-5 border border-slate-200/80 dark:border-slate-800 shadow-[0_2px_10px_rgba(15,23,42,0.04)] dark:shadow-none">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left: Active Staff Check-In Control */}
        <div className="lg:col-span-6 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
                Daily Shift Check-In
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {meta.loggedByManager ? 'Manager proxy for ' : 'Clocking in as '}
                <span className="font-bold text-slate-800 dark:text-slate-200">
                  {effectiveStaff}
                </span>{' '}
                · <span className="font-mono tabular-nums">{formatEventStamp(meta.occurredAt)}</span>
              </p>
            </div>
            <span
              className={`px-2.5 py-1 rounded-md text-[11px] font-bold whitespace-nowrap ${
                activeShiftForStaff
                  ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
              }`}
            >
              {activeShiftForStaff ? 'Clocked In' : 'Off Shift'}
            </span>
          </div>

          {activeShiftForStaff ? (
            <div className="rounded-xl bg-emerald-500/8 border border-emerald-500/20 p-3.5 space-y-3">
              <div className="flex items-center justify-between gap-3">
                <div className="space-y-0.5">
                  <p className="text-xs font-bold text-emerald-800 dark:text-emerald-300 flex items-center gap-1.5 flex-wrap">
                    <Clock className="w-3.5 h-3.5" />
                    On shift since{' '}
                    <span className="font-mono tabular-nums">
                      {formatEventStamp(activeShiftForStaff.occurredAt || activeShiftForStaff.clockInAt)}
                    </span>
                    {activeShiftForStaff.loggedByManager && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-500/15 text-amber-700 dark:text-amber-300 text-[10px] font-bold">
                        <ShieldCheck className="w-3 h-3" />
                        Logged by Manager
                      </span>
                    )}
                  </p>
                  {activeShiftForStaff.startNote && (
                    <p className="text-xs text-slate-600 dark:text-slate-300 flex items-start gap-1.5 pt-1">
                      <StickyNote className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
                      <span>{activeShiftForStaff.startNote}</span>
                    </p>
                  )}
                </div>

                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => handleClockOut(activeShiftForStaff.id)}
                  className="min-h-[44px] shrink-0 inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-bold whitespace-nowrap spring-press disabled:opacity-60"
                >
                  <LogOut className="w-4 h-4" />
                  {meta.loggedByManager ? `Clock Out (${formatEventStamp(meta.occurredAt)})` : 'Clock Out'}
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleClockIn} className="space-y-2.5">
              <div>
                <label
                  htmlFor="pawops-shift-note"
                  className="text-xs font-semibold text-slate-500 dark:text-slate-400"
                >
                  Start of shift note (optional)
                </label>
                <div className="mt-1 flex flex-col sm:flex-row gap-2">
                  <input
                    id="pawops-shift-note"
                    type="text"
                    maxLength={240}
                    value={startNote}
                    onChange={(e) => setStartNote(e.target.value)}
                    placeholder="e.g., Opening cat wing & checking morning delivery..."
                    className="flex-1 min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm focus:outline-none focus:ring-2 focus:ring-[#FC8019]"
                  />
                  <button
                    type="submit"
                    disabled={submitting}
                    className="min-h-[44px] inline-flex items-center justify-center gap-1.5 px-5 py-2.5 rounded-xl bg-[#FC8019] hover:bg-[#E56E0C] text-white text-xs font-bold whitespace-nowrap spring-press disabled:opacity-60"
                  >
                    <LogIn className="w-4 h-4" />
                    {submitting
                      ? 'Clocking In...'
                      : meta.loggedByManager
                        ? `Clock In (${formatEventStamp(meta.occurredAt)})`
                        : 'Clock In'}
                  </button>
                </div>
              </div>
            </form>
          )}
        </div>

        {/* Right: Today's Floor Attendance Log */}
        <div className="lg:col-span-6 lg:border-l lg:border-slate-100 lg:dark:border-slate-800 lg:pl-5 space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-700 dark:text-slate-200">
              Today&apos;s Check-In Log
            </span>
            <span className="text-xs font-mono font-semibold text-slate-500 dark:text-slate-400 tabular-nums">
              {clockedInCount} on floor
            </span>
          </div>

          {todaysCheckIns.length === 0 ? (
            <div className="rounded-xl bg-slate-50 dark:bg-slate-900/60 p-3 text-xs text-slate-500 dark:text-slate-400">
              No shift check-ins logged yet today.
            </div>
          ) : (
            <div className="space-y-2 max-h-44 overflow-y-auto pr-1">
              {todaysCheckIns.slice(0, 6).map((entry) => {
                const isIn = entry.status === 'Clocked In';
                return (
                  <div
                    key={entry.id}
                    className="flex items-start justify-between gap-3 rounded-xl bg-slate-50 dark:bg-slate-900/60 px-3 py-2.5 border border-slate-100 dark:border-slate-800/80"
                  >
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-xs font-bold text-slate-900 dark:text-white truncate">
                          {entry.staffName}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                            isIn
                              ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                              : 'bg-slate-200/80 dark:bg-slate-800 text-slate-600 dark:text-slate-400'
                          }`}
                        >
                          {entry.status}
                        </span>
                        {entry.loggedByManager && (
                          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-700 dark:text-amber-300 text-[10px] font-bold">
                            Logged by Manager
                          </span>
                        )}
                      </div>
                      {entry.startNote && (
                        <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-1">
                          {entry.startNote}
                        </p>
                      )}
                    </div>

                    <div className="text-right shrink-0 font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
                      <div>In {formatEventStamp(entry.clockInAt)}</div>
                      {entry.clockOutAt ? (
                        <div className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
                          <CheckCircle2 className="w-3 h-3" />
                          Out {formatEventStamp(entry.clockOutAt)}
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => handleClockOut(entry.id)}
                          className="text-[11px] font-sans font-bold text-[#FC8019] hover:underline mt-0.5"
                        >
                          Clock out
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
