import React, { useEffect, useRef, useState } from 'react';
import {
  Utensils,
  Camera,
  Copy,
  Share2,
  Trash2,
  CheckCircle2,
  HeartHandshake,
  Loader2,
  Save,
  ShieldCheck,
  CalendarPlus,
} from 'lucide-react';
import BottomSheet from '../ui/BottomSheet';
import { useApp } from '../../context/AppContext';
import {
  createCalendarEvent,
  WorkspaceTokenExpiredError,
} from '../../services/googleWorkspace';
import type { CatSuite, SuiteStatus } from '../../types';
import { compressImageFile } from '../../utils/imageUtils';
import { formatClockTime, formatRelativeTime } from '../../utils/timeUtils';

interface SuiteDetailSheetProps {
  suite: CatSuite | null;
  onClose: () => void;
}

export default function SuiteDetailSheet({ suite, onClose }: SuiteDetailSheetProps) {
  const {
    isAdmin,
    workspaceToken,
    signInWithGoogleAccount,
    invalidateWorkspaceToken,
    logSuiteCare,
    updateSuiteDetails,
    deleteSuite,
    addToast,
  } = useApp();

  const [guestCat, setGuestCat] = useState('');
  const [parentEmail, setParentEmail] = useState('');
  const [careInstructions, setCareInstructions] = useState('');
  const [savingDetails, setSavingDetails] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  // Google Calendar Appointment Confirmation State
  const [calModalOpen, setCalModalOpen] = useState(false);
  const [calTitle, setCalTitle] = useState('');
  const [calDate, setCalDate] = useState('');
  const [calTime, setCalTime] = useState('16:00');
  const [calInviteEmail, setCalInviteEmail] = useState('');
  const [calNotes, setCalNotes] = useState('');
  const [savingCal, setSavingCal] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (suite) {
      setGuestCat(suite.guestCat);
      setParentEmail(suite.parentEmail || '');
      setCareInstructions(suite.careInstructions);
      setConfirmDelete(false);
      setCalModalOpen(false);
    }
  }, [suite]);

  if (!suite) return null;

  const isDirty =
    guestCat.trim() !== suite.guestCat.trim() ||
    parentEmail.trim() !== (suite.parentEmail || '').trim() ||
    careInstructions.trim() !== suite.careInstructions.trim();

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingDetails(true);
    await updateSuiteDetails(suite.id, {
      guestCat: guestCat.trim(),
      parentEmail: parentEmail.trim(),
      careInstructions: careInstructions.trim(),
    });
    setSavingDetails(false);
    addToast('Suite guest profile saved');
  };

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressImageFile(file, 760, 0.78);
      await updateSuiteDetails(suite.id, { photoUrl: compressed });
      addToast('Photo proof saved');
    } catch (err) {
      addToast(err instanceof Error ? err.message : 'Failed to process photo', 'error');
    } finally {
      e.target.value = '';
    }
  };

  const recentLogsSummary = suite.logs
    .slice(0, 3)
    .map((entry) => `- ${entry.action} (${formatClockTime(entry.occurredAt || entry.timestamp)})`)
    .join('\n');

  const careUpdateText = [
    `PawOps Boarding Update — ${guestCat || suite.guestCat || suite.name}`,
    `Suite: ${suite.name} (${suite.status})`,
    `Latest Check: ${suite.lastAction || 'Checked'} at ${formatClockTime(suite.lastCheckAt)}`,
    careInstructions.trim() ? `Care Notes: ${careInstructions.trim()}` : '',
    recentLogsSummary ? `Recent Care Logs:\n${recentLogsSummary}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  const whatsappCareUrl = `https://wa.me/?text=${encodeURIComponent(careUpdateText)}`;

  const handleShareCareUpdate = async () => {
    if (navigator.share) {
      try {
        await navigator.share({ title: `PawOps Update · ${suite.name}`, text: careUpdateText });
        return;
      } catch {
        // Fall through to clipboard copy
      }
    }
    try {
      await navigator.clipboard.writeText(careUpdateText);
      addToast('Pet-parent update copied to clipboard');
    } catch {
      addToast('Select and copy the update card above', 'info');
    }
  };

  const openCalendarBooking = () => {
    const now = new Date();
    const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
      now.getDate()
    ).padStart(2, '0')}`;
    setCalTitle(`PawOps Boarding · ${guestCat || suite.guestCat || suite.name} (${suite.name})`);
    setCalDate(todayStr);
    setCalTime('16:00');
    setCalInviteEmail(parentEmail.trim() || suite.parentEmail || '');
    setCalNotes(careInstructions.trim() || suite.careInstructions || '');
    setCalModalOpen(true);
  };

  const handleConfirmCalendarEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!calTitle.trim() || savingCal) return;
    let token = workspaceToken;
    if (!token) {
      token = await signInWithGoogleAccount();
      if (!token) return;
    }
    const startDate = new Date(`${calDate}T${calTime}:00`);
    if (Number.isNaN(startDate.getTime())) {
      addToast('Choose a valid date and time', 'error');
      return;
    }
    const endDate = new Date(startDate.getTime() + 45 * 60 * 1000);
    setSavingCal(true);
    try {
      await createCalendarEvent(token, {
        summary: calTitle.trim(),
        description: calNotes.trim(),
        location: `PawOps Cat Boarding · ${suite.name}`,
        startIso: startDate.toISOString(),
        endIso: endDate.toISOString(),
        attendeeEmail: calInviteEmail.trim() || undefined,
      });
      addToast(`Scheduled "${calTitle.trim()}" on Google Calendar`);
      setCalModalOpen(false);
    } catch (err) {
      if (err instanceof WorkspaceTokenExpiredError) {
        invalidateWorkspaceToken();
      }
      addToast(err instanceof Error ? err.message : 'Could not schedule Google Calendar event', 'error');
    } finally {
      setSavingCal(false);
    }
  };

  return (
    <>
      <BottomSheet
        open={Boolean(suite)}
        onClose={onClose}
        title={suite.name}
        subtitle={`${suite.id} · Last check ${formatRelativeTime(suite.lastCheckAt)}`}
      >
        {/* Status Switcher */}
        <div className="space-y-1.5">
          <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">Suite Status</span>
          <div className="grid grid-cols-3 gap-2">
            {(['Occupied', 'Vacant', 'Cleaning'] as SuiteStatus[]).map((status) => (
              <button
                key={status}
                type="button"
                onClick={() => updateSuiteDetails(suite.id, { status })}
                className={`min-h-[44px] rounded-xl text-xs font-bold border spring-press ${
                  suite.status === status
                    ? 'bg-[#FC8019] border-[#FC8019] text-white'
                    : 'bg-slate-50 dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:border-slate-300 dark:hover:border-slate-600'
                }`}
              >
                {status}
              </button>
            ))}
          </div>
        </div>

        {/* Quick Care Log Buttons */}
        <div className="space-y-1.5">
          <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">Quick Care Log</span>
          <div className="grid grid-cols-3 gap-2">
            <button
              type="button"
              onClick={() => logSuiteCare(suite.id, 'Fed & Watered')}
              className="min-h-[58px] flex flex-col items-center justify-center gap-1.5 px-2 py-2.5 rounded-xl bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-700 dark:text-emerald-400 text-xs font-bold spring-press"
            >
              <Utensils className="w-4 h-4" />
              <span className="whitespace-nowrap">Fed &amp; Watered</span>
            </button>
            <button
              type="button"
              onClick={() => logSuiteCare(suite.id, 'Litter Cleaned')}
              className="min-h-[58px] flex flex-col items-center justify-center gap-1.5 px-2 py-2.5 rounded-xl bg-sky-500/10 hover:bg-sky-500/20 text-sky-700 dark:text-sky-400 text-xs font-bold spring-press"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span className="whitespace-nowrap">Litter Cleaned</span>
            </button>
            <button
              type="button"
              onClick={() => logSuiteCare(suite.id, 'Play & Check')}
              className="min-h-[58px] flex flex-col items-center justify-center gap-1.5 px-2 py-2.5 rounded-xl bg-[#FC8019]/10 hover:bg-[#FC8019]/20 text-[#FC8019] text-xs font-bold spring-press"
            >
              <HeartHandshake className="w-4 h-4" />
              <span className="whitespace-nowrap">Play &amp; Check</span>
            </button>
          </div>
        </div>

        {/* Guest Details Form */}
        <form onSubmit={handleSaveProfile} className="space-y-3 pt-1">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                Guest Cat Name
              </label>
              <input
                type="text"
                value={guestCat}
                onChange={(e) => setGuestCat(e.target.value)}
                placeholder="e.g., Miso (British Shorthair)"
                className="mt-1 w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm focus:outline-none focus:ring-2 focus:ring-[#FC8019]"
              />
            </div>

            <div>
              <label className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                Pet-Parent Email
              </label>
              <input
                type="email"
                value={parentEmail}
                onChange={(e) => setParentEmail(e.target.value)}
                placeholder="parent@example.com"
                className="mt-1 w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm focus:outline-none focus:ring-2 focus:ring-[#FC8019]"
              />
            </div>
          </div>

          <div>
            <label className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              Care Instructions
            </label>
            <textarea
              rows={2}
              value={careInstructions}
              onChange={(e) => setCareInstructions(e.target.value)}
              placeholder="Diet, medication, temperament, litter schedule..."
              className="mt-1 w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm focus:outline-none focus:ring-2 focus:ring-[#FC8019]"
            />
          </div>

          {isDirty && (
            <button
              type="submit"
              disabled={savingDetails}
              className="w-full min-h-[44px] py-2.5 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-bold inline-flex items-center justify-center gap-1.5 spring-press disabled:opacity-60"
            >
              <Save className="w-4 h-4" />
              {savingDetails ? 'Saving Details...' : 'Save Guest Details'}
            </button>
          )}
        </form>

        {/* Camera Capture, Pet-Parent Care Update & Google Calendar Scheduling */}
        <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <Camera className="w-4 h-4 text-[#FC8019]" />
              <h4 className="text-xs font-bold text-slate-900 dark:text-white">
                Photo Proof &amp; Pet-Parent Update
              </h4>
            </div>

            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              capture="environment"
              className="hidden"
              onChange={handlePhotoUpload}
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-bold whitespace-nowrap shrink-0 spring-press"
            >
              <Camera className="w-3.5 h-3.5" />
              {suite.photoUrl ? 'Capture New Photo' : 'Capture Photo'}
            </button>
          </div>

          {suite.photoUrl && (
            <img
              src={suite.photoUrl}
              alt={suite.name}
              referrerPolicy="no-referrer"
              className="w-full h-44 object-cover rounded-xl border border-slate-200 dark:border-slate-700"
            />
          )}

          <div className="space-y-3 p-3.5 rounded-xl bg-slate-50 dark:bg-slate-900/75 border border-slate-200/70 dark:border-slate-800">
            <pre className="text-xs leading-relaxed text-slate-700 dark:text-slate-200 whitespace-pre-wrap font-sans">
              {careUpdateText}
            </pre>
            <div className="flex flex-wrap gap-2">
              <a
                href={whatsappCareUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="flex-1 min-h-[42px] px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap spring-press"
              >
                <Share2 className="w-3.5 h-3.5" />
                Share to WhatsApp
              </a>
              <button
                type="button"
                onClick={handleShareCareUpdate}
                className="min-h-[42px] px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 whitespace-nowrap spring-press"
              >
                <Copy className="w-3.5 h-3.5" />
                Copy Update
              </button>
            </div>
          </div>

          <button
            type="button"
            onClick={openCalendarBooking}
            className="w-full min-h-[42px] inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/70 hover:border-[#FC8019] text-xs font-bold text-slate-700 dark:text-slate-200 spring-press"
          >
            <CalendarPlus className="w-4 h-4 text-[#FC8019]" />
            Schedule Boarding Check-In / Pickup on Google Calendar
          </button>
        </div>

        {/* Recent Suite Logs */}
        {suite.logs.length > 0 && (
          <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2">
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              Recent Suite Checks
            </span>
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {suite.logs.slice(0, 6).map((entry) => (
                <div key={entry.id} className="py-2 flex items-center justify-between gap-2 text-xs">
                  <div className="min-w-0">
                    <span className="font-medium text-slate-800 dark:text-slate-200">
                      {entry.action}{' '}
                      <span className="text-slate-400 font-normal">· {entry.staff}</span>
                    </span>
                    {entry.loggedByManager && (
                      <span className="ml-2 inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-700 dark:text-amber-300 text-[10px] font-bold">
                        <ShieldCheck className="w-2.5 h-2.5" />
                        Logged by Manager
                      </span>
                    )}
                  </div>
                  <span className="text-slate-400 font-mono tabular-nums shrink-0">
                    {formatClockTime(entry.occurredAt || entry.timestamp)} ·{' '}
                    {formatRelativeTime(entry.occurredAt || entry.timestamp)}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Admin Delete Action */}
        {isAdmin && (
          <div className="pt-3 border-t border-slate-100 dark:border-slate-800">
            {confirmDelete ? (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={async () => {
                    await deleteSuite(suite.id);
                    onClose();
                  }}
                  className="flex-1 min-h-[44px] rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold spring-press"
                >
                  Confirm Delete Suite
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDelete(false)}
                  className="min-h-[44px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-600 dark:text-slate-300 spring-press"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmDelete(true)}
                className="w-full min-h-[44px] rounded-xl border border-red-200 dark:border-red-900/50 text-red-600 dark:text-red-400 text-xs font-bold inline-flex items-center justify-center gap-1.5 hover:bg-red-50 dark:hover:bg-red-950/30 spring-press"
              >
                <Trash2 className="w-4 h-4" />
                Delete Suite
              </button>
            )}
          </div>
        )}
      </BottomSheet>

      {/* Google Calendar Appointment Confirmation Modal */}
      <BottomSheet
        open={calModalOpen}
        onClose={() => setCalModalOpen(false)}
        title="Confirm Boarding Calendar Event"
        subtitle="Review details before adding this appointment to Google Calendar"
      >
        <form onSubmit={handleConfirmCalendarEvent} className="space-y-3.5">
          <div>
            <label className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              Event Title
            </label>
            <input
              type="text"
              required
              maxLength={200}
              value={calTitle}
              onChange={(e) => setCalTitle(e.target.value)}
              className="mt-1 w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm focus:outline-none focus:ring-2 focus:ring-[#FC8019]"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-semibold text-slate-500 dark:text-slate-400">Date</label>
              <input
                type="date"
                required
                value={calDate}
                onChange={(e) => setCalDate(e.target.value)}
                className="mt-1 w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm font-mono"
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-500 dark:text-slate-400">Time</label>
              <input
                type="time"
                required
                value={calTime}
                onChange={(e) => setCalTime(e.target.value)}
                className="mt-1 w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm font-mono"
              />
            </div>
          </div>
          <div>
            <label className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              Pet-Parent Invite Email (optional)
            </label>
            <input
              type="email"
              value={calInviteEmail}
              onChange={(e) => setCalInviteEmail(e.target.value)}
              placeholder="parent@example.com"
              className="mt-1 w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm focus:outline-none focus:ring-2 focus:ring-[#FC8019]"
            />
          </div>
          <div>
            <label className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              Care Notes
            </label>
            <textarea
              rows={3}
              value={calNotes}
              onChange={(e) => setCalNotes(e.target.value)}
              className="mt-1 w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm focus:outline-none focus:ring-2 focus:ring-[#FC8019]"
            />
          </div>
          <div className="flex items-center gap-2 pt-1">
            <button
              type="button"
              onClick={() => setCalModalOpen(false)}
              className="min-h-[44px] px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 spring-press"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={savingCal || !calTitle.trim()}
              className="flex-1 min-h-[44px] inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#FC8019] hover:bg-[#E56E0C] text-white text-xs font-bold spring-press disabled:opacity-55"
            >
              {savingCal ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <CalendarPlus className="w-4 h-4" />
              )}
              {savingCal ? 'Adding Event...' : 'Confirm & Add to Calendar'}
            </button>
          </div>
        </form>
      </BottomSheet>
    </>
  );
}
