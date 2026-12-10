import React, { useMemo, useState } from 'react';
import {
  Cat,
  AlertTriangle,
  Clock,
  Send,
  Share2,
  Sparkles,
  Loader2,
  Activity,
  Copy,
  Users,
  CheckCircle2,
  XCircle,
  Download,
  FolderUp,
  ShieldAlert,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { exportAllPawOpsCsv } from '../../utils/csvExport';
import { formatRelativeTime, formatClockTime } from '../../utils/timeUtils';
import DriveBackupModal from '../ui/DriveBackupModal';

export default function HandoverTab() {
  const { data, metrics, staffName, isAdmin, logHandover, addToast } = useApp();
  const [notes, setNotes] = useState('');
  const [briefing, setBriefing] = useState<string[]>([]);
  const [loadingBriefing, setLoadingBriefing] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [driveModalOpen, setDriveModalOpen] = useState(false);

  const handleLog = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!notes.trim() || submitting) return;
    setSubmitting(true);
    await logHandover(notes);
    setSubmitting(false);
    setNotes('');
  };

  const handleExportCsv = () => {
    if (!data) {
      addToast('Operations data is still loading', 'info');
      return;
    }
    const res = exportAllPawOpsCsv(data);
    addToast(`Downloaded ${res.fileCount} Excel CSV spreadsheets`);
  };

  const whatsappSummary = useMemo(() => {
    const lowItems = (data?.inventory || [])
      .filter((i) => i.stock <= i.minThreshold)
      .map((i) => `- ${i.name} (${i.stock} left, min ${i.minThreshold})`)
      .join('\n');

    const latestNote =
      notes.trim() || data?.handovers?.[0]?.notes || 'All suites checked and settled.';

    return [
      `PAWOPS SHIFT HANDOVER (${staffName})`,
      `Active Suites: ${metrics.activeSuites}/${metrics.totalSuites}`,
      `Staff On Duty: ${metrics.staffOnDuty}`,
      `Low Stock Alerts: ${metrics.lowStockCount}`,
      `Overdue Tasks: ${metrics.overdueTasks}`,
      '',
      `Notes: ${latestNote}`,
      lowItems ? `\nLow Stock:\n${lowItems}` : '',
    ]
      .filter(Boolean)
      .join('\n');
  }, [data, metrics, notes, staffName]);

  const whatsappUrl = `https://wa.me/?text=${encodeURIComponent(whatsappSummary)}`;

  const handleCopySummary = async () => {
    try {
      await navigator.clipboard.writeText(whatsappSummary);
      addToast('Shift handover summary copied to clipboard');
    } catch {
      addToast('Could not copy summary', 'error');
    }
  };

  const handleAiBriefing = async () => {
    setLoadingBriefing(true);
    try {
      const res = await fetch('/api/ai/shift-briefing', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contextSnapshot: data
            ? {
                occupiedSuites: data.suites
                  .filter((s) => s.status === 'Occupied')
                  .map((s) => ({
                    id: s.id,
                    name: s.name,
                    guestCat: s.guestCat,
                    lastAction: s.lastAction,
                  })),
                lowStock: data.inventory
                  .filter((i) => i.stock <= i.minThreshold)
                  .map((i) => ({
                    id: i.id,
                    name: i.name,
                    stock: i.stock,
                    minThreshold: i.minThreshold,
                  })),
                overdueTasks: data.roster
                  .filter((t) => !t.completed && new Date(t.dueIso).getTime() < Date.now())
                  .map((t) => ({
                    title: t.title,
                    assignedTo: t.assignedTo,
                    dueTime: t.dueTime,
                  })),
                recentActivity: data.activity.slice(0, 12),
              }
            : undefined,
        }),
      });
      const json = (await res.json()) as { bullets?: string[]; error?: string };
      if (!res.ok) throw new Error(json.error || 'Failed to generate AI shift briefing.');
      setBriefing(json.bullets || []);
      addToast('AI Shift Briefing ready');
    } catch (err) {
      addToast(err instanceof Error ? err.message : 'Could not generate shift briefing', 'error');
    } finally {
      setLoadingBriefing(false);
    }
  };

  const summaryTiles = [
    {
      id: 'suites',
      label: 'Active Suites',
      value: `${metrics.activeSuites}/${metrics.totalSuites}`,
      healthy: metrics.totalSuites > 0,
      statusText: metrics.activeSuites > 0 ? 'Boarders Active' : 'All Suites Vacant',
      icon: Cat,
    },
    {
      id: 'stock',
      label: 'Low Stock Count',
      value: String(metrics.lowStockCount),
      healthy: metrics.lowStockCount === 0,
      statusText: metrics.lowStockCount === 0 ? 'Shelves Stocked' : 'Reorder Needed',
      icon: AlertTriangle,
    },
    {
      id: 'tasks',
      label: 'Overdue Tasks',
      value: String(metrics.overdueTasks),
      healthy: metrics.overdueTasks === 0,
      statusText: metrics.overdueTasks === 0 ? 'On Schedule' : 'Action Overdue',
      icon: Clock,
    },
    {
      id: 'staff',
      label: 'Staff On Duty',
      value: String(metrics.staffOnDuty),
      healthy: metrics.staffOnDuty > 0,
      statusText: metrics.staffOnDuty > 0 ? 'Floor Covered' : 'No Staff Checked In',
      icon: Users,
    },
  ];

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-xl font-extrabold tracking-tight text-slate-900 dark:text-white">
          Owner Master View &amp; Shift Handover
        </h2>
        <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-0.5">
          At-a-glance floor health, Excel/CSV exports, Gemini shift digest, and full audit trail.
        </p>
      </div>

      {/* High-Contrast Owner Master Summary Card */}
      <section
        aria-label="Owner Master Summary"
        className="bg-slate-950 dark:bg-[#11161D] text-white rounded-2xl p-5 border border-slate-800 shadow-lg space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <span className="text-[11px] font-extrabold uppercase tracking-wider text-[#FC8019]">
              Owner Master Summary
            </span>
            <h3 className="text-base sm:text-lg font-extrabold text-white mt-0.5">
              Live Store &amp; Boarding Health
            </h3>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleExportCsv}
              className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold whitespace-nowrap spring-press"
            >
              <Download className="w-4 h-4" />
              Export All Data (CSV)
            </button>
            {isAdmin && (
              <button
                type="button"
                onClick={() => setDriveModalOpen(true)}
                className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-white text-xs font-bold whitespace-nowrap spring-press"
              >
                <FolderUp className="w-4 h-4 text-[#FC8019]" />
                Save Code to Drive
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {summaryTiles.map((tile) => {
            const Icon = tile.icon;
            return (
              <div
                key={tile.id}
                className={`rounded-2xl p-4 border-2 transition-colors ${
                  tile.healthy
                    ? 'bg-emerald-950/55 border-emerald-500/70'
                    : 'bg-red-950/65 border-red-500/80'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-200 truncate">{tile.label}</span>
                  {tile.healthy ? (
                    <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
                  ) : (
                    <XCircle className="w-5 h-5 text-red-400 shrink-0" />
                  )}
                </div>

                <div className="flex items-baseline justify-between gap-2 mt-2.5">
                  <span
                    className={`text-3xl sm:text-4xl font-extrabold font-mono tabular-nums ${
                      tile.healthy ? 'text-emerald-300' : 'text-red-300'
                    }`}
                  >
                    {tile.value}
                  </span>
                  <Icon
                    className={`w-4 h-4 shrink-0 ${
                      tile.healthy ? 'text-emerald-400/80' : 'text-red-400/80'
                    }`}
                  />
                </div>

                <div className="mt-2 flex items-center gap-1.5">
                  <span
                    className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                      tile.healthy ? 'bg-emerald-400' : 'bg-red-400'
                    }`}
                    aria-hidden="true"
                  />
                  <span
                    className={`text-xs font-bold ${
                      tile.healthy ? 'text-emerald-200' : 'text-red-200'
                    }`}
                  >
                    {tile.statusText}
                  </span>
                </div>
              </div>
            );
          })}
        </div>

        {metrics.humanTicketsOpen > 0 && (
          <div className="rounded-xl bg-red-500/20 border border-red-400/60 px-4 py-2.5 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-xs font-bold text-red-100">
              <ShieldAlert className="w-4 h-4 text-red-300 shrink-0" />
              <span>
                {metrics.humanTicketsOpen} pet-parent inquiry{' '}
                {metrics.humanTicketsOpen === 1 ? 'ticket requires' : 'tickets require'} human
                staff action in Ops AI &rarr; Client Comms.
              </span>
            </div>
            <span className="px-2.5 py-0.5 rounded-md bg-red-500 text-white text-[11px] font-mono font-bold tabular-nums shrink-0">
              {metrics.humanTicketsOpen} OPEN
            </span>
          </div>
        )}
      </section>

      {/* Main 2-Column Split on Desktop */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left: AI Shift Briefing + Handover Composer */}
        <div className="lg:col-span-7 space-y-5">
          {/* AI Shift Briefing */}
          <div className="bg-white dark:bg-[#161B22] rounded-2xl p-5 border border-slate-200/80 dark:border-slate-800 space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-[#FC8019]" />
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  AI Shift Briefing
                </h3>
              </div>
              <button
                type="button"
                onClick={handleAiBriefing}
                disabled={loadingBriefing}
                className="min-h-[40px] inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-bold whitespace-nowrap spring-press disabled:opacity-60"
              >
                {loadingBriefing ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Sparkles className="w-4 h-4 text-[#FC8019]" />
                )}
                {loadingBriefing ? 'Summarizing Shift...' : 'Generate 3-Bullet Digest'}
              </button>
            </div>

            {briefing.length > 0 ? (
              <ul className="space-y-2.5 text-sm text-slate-700 dark:text-slate-200 pt-1">
                {briefing.map((bullet, idx) => (
                  <li key={idx} className="flex items-start gap-2.5 leading-relaxed">
                    <span className="font-mono text-xs font-bold text-[#FC8019] mt-0.5 tabular-nums">
                      0{idx + 1}.
                    </span>
                    <span>{bullet}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                Generate a concise 3-bullet manager digest summarizing today&rsquo;s suite care logs,
                low-stock items, and overdue roster tasks.
              </p>
            )}
          </div>

          {/* Shift Handover Notes Box */}
          <form
            onSubmit={handleLog}
            className="bg-white dark:bg-[#161B22] rounded-2xl p-5 border border-slate-200/80 dark:border-slate-800 space-y-3.5"
          >
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Shift Handover Notes
              </h3>
              <button
                type="button"
                onClick={handleCopySummary}
                className="inline-flex items-center gap-1 text-xs font-semibold text-slate-500 dark:text-slate-400 hover:text-[#FC8019]"
              >
                <Copy className="w-3.5 h-3.5" />
                Copy Text
              </button>
            </div>

            <textarea
              rows={3}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Share feeding quirks, check-in timings, or low-stock follow-ups for the incoming team..."
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm focus:outline-none focus:ring-2 focus:ring-[#FC8019]"
            />

            <div className="flex flex-col sm:flex-row gap-2.5">
              <button
                type="submit"
                disabled={submitting || !notes.trim()}
                className="flex-1 min-h-[44px] py-2.5 px-4 rounded-xl bg-[#FC8019] hover:bg-[#E56E0C] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap spring-press disabled:opacity-55"
              >
                <Send className="w-4 h-4" />
                Log Handover
              </button>

              <a
                href={whatsappUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="flex-1 min-h-[44px] py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap spring-press"
              >
                <Share2 className="w-4 h-4" />
                Share to WhatsApp
              </a>
            </div>

            {(data?.handovers?.length ?? 0) > 0 && (
              <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
                <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                  Previous Shift Notes
                </span>
                {data?.handovers.slice(0, 3).map((entry) => (
                  <div key={entry.id} className="text-xs space-y-0.5">
                    <p className="text-slate-800 dark:text-slate-200 leading-relaxed">
                      {entry.notes}
                    </p>
                    <p className="text-slate-400 font-mono tabular-nums">
                      {entry.staff} · {formatClockTime(entry.timestamp)} ({formatRelativeTime(entry.timestamp)})
                    </p>
                  </div>
                ))}
              </div>
            )}
          </form>
        </div>

        {/* Right: Recent Activity Audit Feed */}
        <div className="lg:col-span-5 bg-white dark:bg-[#161B22] rounded-2xl p-5 border border-slate-200/80 dark:border-slate-800 space-y-3">
          <div className="flex items-center gap-2">
            <Activity className="w-4 h-4 text-[#FC8019]" />
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              Recent Activity Audit Feed
            </h3>
          </div>

          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {(data?.activity || []).slice(0, 14).map((entry) => (
              <div key={entry.id} className="py-2.5 flex items-start justify-between gap-3 text-xs">
                <div className="space-y-0.5 min-w-0">
                  <p className="font-medium text-slate-800 dark:text-slate-200 leading-snug">
                    {entry.message}
                  </p>
                  <p className="text-slate-400">{entry.staff}</p>
                </div>
                <span className="text-[11px] text-slate-400 font-mono tabular-nums shrink-0">
                  {formatClockTime(entry.timestamp)} · {formatRelativeTime(entry.timestamp)}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>

      <DriveBackupModal open={driveModalOpen} onClose={() => setDriveModalOpen(false)} />
    </div>
  );
}
