import React, { useEffect, useRef, useState } from 'react';
import {
  Utensils,
  Sparkles,
  Camera,
  Copy,
  Share2,
  Trash2,
  CheckCircle2,
  HeartHandshake,
  Loader2,
  Save,
  Mail,
  Send,
  ShieldCheck,
  LogIn,
  CalendarPlus,
} from 'lucide-react';
import BottomSheet from '../ui/BottomSheet';
import { useApp } from '../../context/AppContext';
import {
  createCalendarEvent,
  sendGmailMessage,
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
  const [generating, setGenerating] = useState(false);
  const [savingDetails, setSavingDetails] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  // Client Email Draft & Confirmation State
  const [draftingEmail, setDraftingEmail] = useState(false);
  const [emailModalOpen, setEmailModalOpen] = useState(false);
  const [emailTo, setEmailTo] = useState('');
  const [emailSubject, setEmailSubject] = useState('');
  const [emailBody, setEmailBody] = useState('');
  const [sendingEmail, setSendingEmail] = useState(false);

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
      setEmailModalOpen(false);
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

  const generateReportForImage = async (imageBase64?: string) => {
    setGenerating(true);
    try {
      const res = await fetch('/api/ai/pet-report', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          suiteId: suite.id,
          imageBase64,
          suiteName: suite.name,
          guestCat: guestCat || suite.guestCat || 'your cat',
          recentAction: suite.lastAction,
          careInstructions: careInstructions || suite.careInstructions,
        }),
      });
      const json = (await res.json()) as {
        report?: string;
        reportSig?: string;
        reportExp?: number;
        error?: string;
      };
      if (!res.ok || !json.report) {
        throw new Error(json.error || 'Unable to generate pet-parent update.');
      }
      await updateSuiteDetails(suite.id, {
        aiReport: json.report,
        reportSig: json.reportSig,
        reportExp: json.reportExp,
      });
      addToast('AI Pet-Parent Report Card ready');
    } catch (err) {
      addToast(err instanceof Error ? err.message : 'Failed to generate AI report', 'error');
    } finally {
      setGenerating(false);
    }
  };

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressImageFile(file, 760, 0.78);
      await updateSuiteDetails(suite.id, { photoUrl: compressed });
      addToast('Photo proof saved — crafting pet-parent update...', 'info');
      await generateReportForImage(compressed);
    } catch (err) {
      addToast(err instanceof Error ? err.message : 'Failed to process photo', 'error');
    } finally {
      e.target.value = '';
    }
  };

  const handleShareReport = async () => {
    if (!suite.aiReport) return;
    const text = `PawOps Boarding Update — ${guestCat || suite.name}\n\n${suite.aiReport}`;
    if (navigator.share) {
      try {
        await navigator.share({ title: `PawOps Update · ${suite.name}`, text });
        return;
      } catch {
        // Fall through to clipboard copy
      }
    }
    try {
      await navigator.clipboard.writeText(text);
      addToast('Pet-parent update copied to clipboard');
    } catch {
      addToast('Select and copy the update card above', 'info');
    }
  };

  const handlePrepareEmail = async () => {
    setDraftingEmail(true);
    try {
      const res = await fetch('/api/ai/client-email-draft', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          suiteId: suite.id,
          suiteName: suite.name,
          guestCat: guestCat || suite.guestCat || 'your cat',
          careInstructions: careInstructions || suite.careInstructions,
          aiReport: suite.aiReport,
          logs: suite.logs,
          hasPhoto: Boolean(suite.photoUrl),
        }),
      });
      const json = (await res.json()) as { subject?: string; body?: string; error?: string };
      if (!res.ok || !json.subject || !json.body) {
        throw new Error(json.error || 'Could not draft daily report email.');
      }
      setEmailTo(parentEmail.trim() || suite.parentEmail || '');
      setEmailSubject(json.subject);
      setEmailBody(json.body);
      setEmailModalOpen(true);
    } catch (err) {
      addToast(err instanceof Error ? err.message : 'Email draft failed', 'error');
    } finally {
      setDraftingEmail(false);
    }
  };

  const handleSendViaGmail = async () => {
    if (!emailTo.trim()) {
      addToast('Enter the pet-parent email address first', 'error');
      return;
    }
    let token = workspaceToken;
    if (!token) {
      token = await signInWithGoogleAccount();
      if (!token) return;
    }
    setSendingEmail(true);
    try {
      await sendGmailMessage(token, {
        to: emailTo.trim(),
        subject: emailSubject,
        body: emailBody,
        inlineImageDataUrl: suite.photoUrl.startsWith('data:image/') ? suite.photoUrl : undefined,
      });
      if (emailTo.trim() !== (suite.parentEmail || '').trim()) {
        await updateSuiteDetails(suite.id, { parentEmail: emailTo.trim() });
      }
      addToast(`Pet-parent report emailed to ${emailTo.trim()}`);
      setEmailModalOpen(false);
    } catch (err) {
      if (err instanceof WorkspaceTokenExpiredError) {
        invalidateWorkspaceToken();
      }
      addToast(err instanceof Error ? err.message : 'Could not send Gmail message', 'error');
    } finally {
      setSendingEmail(false);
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

        {/* Camera Capture, AI Pet-Parent Report Card & Direct Gmail Email */}
        <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <Sparkles className="w-4 h-4 text-[#FC8019]" />
              <h4 className="text-xs font-bold text-slate-900 dark:text-white">
                Photo Proof &amp; AI Pet-Parent Report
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

          {generating ? (
            <div className="flex items-center gap-2 text-xs font-semibold text-[#FC8019] py-2">
              <Loader2 className="w-4 h-4 animate-spin" />
              Writing a warm 2-sentence pet-parent update from photo and care log...
            </div>
          ) : suite.aiReport ? (
            <div className="space-y-3 p-3.5 rounded-xl bg-slate-50 dark:bg-slate-900/75 border border-slate-200/70 dark:border-slate-800">
              <p className="text-xs leading-relaxed text-slate-700 dark:text-slate-200">
                {suite.aiReport}
              </p>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={handlePrepareEmail}
                  disabled={draftingEmail}
                  className="flex-1 min-h-[42px] px-3 py-2 rounded-xl bg-[#FC8019] hover:bg-[#E56E0C] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap spring-press disabled:opacity-60"
                >
                  {draftingEmail ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Mail className="w-3.5 h-3.5" />
                  )}
                  Email Daily Report
                </button>
                <button
                  type="button"
                  onClick={handleShareReport}
                  className="min-h-[42px] px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 whitespace-nowrap spring-press"
                >
                  <Copy className="w-3.5 h-3.5" />
                  <Share2 className="w-3.5 h-3.5" />
                  Copy
                </button>
                <button
                  type="button"
                  onClick={() =>
                    generateReportForImage(
                      suite.photoUrl.startsWith('data:') ? suite.photoUrl : undefined
                    )
                  }
                  className="min-h-[42px] px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap spring-press"
                >
                  Regenerate
                </button>
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl bg-slate-50 dark:bg-slate-900/60">
              <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed flex-1">
                Upload a photo or draft an automated pet-parent update email directly from care logs.
              </p>
              <div className="flex items-center gap-2">
                {suite.guestCat && (
                  <button
                    type="button"
                    onClick={() =>
                      generateReportForImage(
                        suite.photoUrl.startsWith('data:') ? suite.photoUrl : undefined
                      )
                    }
                    className="min-h-[38px] px-3 py-1.5 rounded-xl bg-[#FC8019]/15 text-[#FC8019] text-xs font-bold whitespace-nowrap shrink-0 spring-press"
                  >
                    Draft Report
                  </button>
                )}
                <button
                  type="button"
                  onClick={handlePrepareEmail}
                  disabled={draftingEmail}
                  className="min-h-[38px] inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-bold whitespace-nowrap spring-press"
                >
                  <Mail className="w-3.5 h-3.5" />
                  Email Parent
                </button>
              </div>
            </div>
          )}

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

      {/* Gmail Send Confirmation Modal */}
      <BottomSheet
        open={emailModalOpen}
        onClose={() => setEmailModalOpen(false)}
        title="Confirm Daily Pet-Parent Email"
        subtitle="Review recipient and message before sending via Gmail"
      >
        <div className="space-y-3.5">
          <div>
            <label className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              Recipient Email
            </label>
            <input
              type="email"
              value={emailTo}
              onChange={(e) => setEmailTo(e.target.value)}
              placeholder="pet.parent@example.com"
              className="mt-1 w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm focus:outline-none focus:ring-2 focus:ring-[#FC8019]"
            />
          </div>

          <div>
            <label className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              Subject
            </label>
            <input
              type="text"
              value={emailSubject}
              onChange={(e) => setEmailSubject(e.target.value)}
              className="mt-1 w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm focus:outline-none focus:ring-2 focus:ring-[#FC8019]"
            />
          </div>

          <div>
            <label className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              Email Body
            </label>
            <textarea
              rows={6}
              value={emailBody}
              onChange={(e) => setEmailBody(e.target.value)}
              className="mt-1 w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm focus:outline-none focus:ring-2 focus:ring-[#FC8019]"
            />
          </div>

          {suite.photoUrl.startsWith('data:image/') && (
            <p className="text-xs font-semibold text-emerald-600 dark:text-emerald-400">
              Latest captured suite photo will be attached automatically.
            </p>
          )}

          {!workspaceToken && (
            <div className="rounded-xl bg-amber-500/10 border border-amber-500/25 p-3 text-xs text-amber-800 dark:text-amber-300 flex items-center justify-between gap-2">
              <span>Connect Gmail to send this email directly from PawOps.</span>
              <button
                type="button"
                onClick={() => void signInWithGoogleAccount()}
                className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-amber-300 dark:border-amber-700 font-bold spring-press"
              >
                <LogIn className="w-3.5 h-3.5 text-[#FC8019]" />
                Sign In
              </button>
            </div>
          )}

          <div className="flex items-center gap-2 pt-1">
            <button
              type="button"
              onClick={() => setEmailModalOpen(false)}
              className="min-h-[44px] px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 spring-press"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleSendViaGmail}
              disabled={sendingEmail || !emailTo.trim()}
              className="flex-1 min-h-[44px] inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#FC8019] hover:bg-[#E56E0C] text-white text-xs font-bold spring-press disabled:opacity-55"
            >
              {sendingEmail ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Send className="w-4 h-4" />
              )}
              {sendingEmail ? 'Sending via Gmail...' : 'Confirm & Send Email'}
            </button>
          </div>
        </div>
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
