import { Clock, ShieldCheck, UserCheck } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import type { BackdatePreset } from '../../types';
import { formatEventStamp, getLocalDateString } from '../../utils/timeUtils';

const PRESETS: Array<{ id: BackdatePreset; label: string }> = [
  { id: 'now', label: 'Now' },
  { id: '15m', label: '15m ago' },
  { id: '30m', label: '30m ago' },
  { id: '1h', label: '1h ago' },
  { id: '2h', label: '2h ago' },
  { id: 'custom', label: 'Date & Time' },
];

export default function ManagerProxyBar() {
  const {
    isAdmin,
    staffName,
    staffOptions,
    proxyStaff,
    setProxyStaff,
    backdatePreset,
    setBackdatePreset,
    customEventDate,
    setCustomEventDate,
    customEventTime,
    setCustomEventTime,
    getEffectiveEventMeta,
  } = useApp();

  if (!isAdmin) return null;

  const meta = getEffectiveEventMeta();
  const isProxyingOther = meta.actorStaff.toLowerCase() !== staffName.toLowerCase();
  const isBackdated = backdatePreset !== 'now';
  const maxDate = getLocalDateString();
  const minDate = getLocalDateString(new Date(Date.now() - 30 * 24 * 60 * 60 * 1000));

  return (
    <div className="bg-amber-50/90 dark:bg-[#1C2128] border-b border-amber-200/80 dark:border-slate-700 px-3 sm:px-4 lg:px-6 py-2">
      <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2 sm:gap-3">
          <span className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-[#FC8019]">
            <ShieldCheck className="w-3.5 h-3.5" />
            Manager Proxy
          </span>

          {/* Logging For: [Staff Dropdown] */}
          <label className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-white dark:bg-slate-900 border border-amber-200 dark:border-slate-700 text-xs font-semibold text-slate-800 dark:text-slate-100">
            <UserCheck className="w-3.5 h-3.5 text-[#FC8019] shrink-0" />
            <span className="text-slate-500 dark:text-slate-400">Logging For:</span>
            <select
              value={proxyStaff}
              onChange={(e) => setProxyStaff(e.target.value)}
              aria-label="Logging on behalf of staff member"
              className="bg-transparent font-bold focus:outline-none cursor-pointer pr-1"
            >
              {staffOptions.map((member) => (
                <option key={member} value={member} className="bg-white dark:bg-slate-900">
                  {member}
                </option>
              ))}
            </select>
          </label>

          {/* Event Time Quick-Picker */}
          <div className="flex flex-wrap items-center gap-1">
            <span className="inline-flex items-center gap-1 text-xs font-semibold text-slate-600 dark:text-slate-300 mr-0.5">
              <Clock className="w-3.5 h-3.5 text-[#FC8019]" />
              Event Time:
            </span>
            <div className="inline-flex flex-wrap items-center gap-1 p-0.5 rounded-xl bg-white dark:bg-slate-900 border border-amber-200 dark:border-slate-700">
              {PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => setBackdatePreset(preset.id)}
                  className={`min-h-[28px] px-2.5 py-0.5 rounded-lg text-[11px] font-bold transition-colors spring-press ${
                    backdatePreset === preset.id
                      ? 'bg-[#FC8019] text-white'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  {preset.label}
                </button>
              ))}
            </div>

            {backdatePreset === 'custom' && (
              <div className="inline-flex items-center gap-1">
                <input
                  type="date"
                  min={minDate}
                  max={maxDate}
                  value={customEventDate}
                  onChange={(e) => setCustomEventDate(e.target.value)}
                  aria-label="Custom backdated event date"
                  className="min-h-[30px] px-2 py-0.5 rounded-lg border border-[#FC8019] bg-white dark:bg-slate-900 text-xs font-mono font-bold text-slate-800 dark:text-slate-100 focus:outline-none"
                />
                <input
                  type="time"
                  value={customEventTime}
                  onChange={(e) => setCustomEventTime(e.target.value)}
                  aria-label="Custom backdated event time"
                  className="min-h-[30px] px-2 py-0.5 rounded-lg border border-[#FC8019] bg-white dark:bg-slate-900 text-xs font-mono font-bold text-slate-800 dark:text-slate-100 focus:outline-none"
                />
              </div>
            )}
          </div>
        </div>

        <div className="text-[11px] font-mono tabular-nums text-slate-600 dark:text-slate-300">
          {isProxyingOther || isBackdated ? (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md bg-[#FC8019]/15 text-[#FC8019] font-bold">
              Logged by Manager · {meta.actorStaff} @ {formatEventStamp(meta.occurredAt)}
            </span>
          ) : (
            <span>Real-time floor logging active</span>
          )}
        </div>
      </div>
    </div>
  );
}
