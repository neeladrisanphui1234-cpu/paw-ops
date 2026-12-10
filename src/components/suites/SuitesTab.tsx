import React, { useState } from 'react';
import { Cat, Clock, Camera, Plus, Sparkles, ChevronRight } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import type { SuiteStatus } from '../../types';
import { formatRelativeTime } from '../../utils/timeUtils';
import SkeletonCard from '../ui/SkeletonCard';
import BottomSheet from '../ui/BottomSheet';
import SuiteDetailSheet from './SuiteDetailSheet';

const STATUS_BADGE: Record<SuiteStatus, string> = {
  Occupied: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300',
  Vacant: 'bg-slate-200/80 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
  Cleaning: 'bg-amber-500/15 text-amber-700 dark:text-amber-300',
};

interface SuitesTabProps {
  addModalOpen: boolean;
  setAddModalOpen: (open: boolean) => void;
}

export default function SuitesTab({ addModalOpen, setAddModalOpen }: SuitesTabProps) {
  const { data, loading, isAdmin, addSuite } = useApp();
  const [selectedSuiteId, setSelectedSuiteId] = useState<string | null>(null);
  const [newName, setNewName] = useState('');
  const [newGuestCat, setNewGuestCat] = useState('');
  const [newStatus, setNewStatus] = useState<SuiteStatus>('Vacant');
  const [newNotes, setNewNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const selectedSuite = data?.suites.find((s) => s.id === selectedSuiteId) || null;

  const handleCreateSuite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim() || submitting) return;
    setSubmitting(true);
    const ok = await addSuite({
      name: newName.trim(),
      guestCat: newGuestCat.trim(),
      status: newStatus,
      careInstructions: newNotes.trim(),
    });
    setSubmitting(false);
    if (ok) {
      setNewName('');
      setNewGuestCat('');
      setNewStatus('Vacant');
      setNewNotes('');
      setAddModalOpen(false);
    }
  };

  if (loading) {
    return (
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        <SkeletonCard />
        <SkeletonCard />
        <SkeletonCard />
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex items-end justify-between gap-4">
        <div>
          <h2 className="text-xl font-extrabold tracking-tight text-slate-900 dark:text-white">
            Cat Boarding Suites
          </h2>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            Tap any suite to log care checks, capture photo proof, or generate an AI pet-parent report.
          </p>
        </div>

        {isAdmin && (
          <button
            type="button"
            onClick={() => setAddModalOpen(true)}
            className="min-h-[44px] inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#FC8019] hover:bg-[#E56E0C] text-white text-xs font-bold shadow-sm whitespace-nowrap shrink-0 spring-press"
          >
            <Plus className="w-4 h-4" />
            Add Suite
          </button>
        )}
      </div>

      {data?.suites.length === 0 ? (
        <div className="bg-white dark:bg-[#161B22] rounded-2xl p-8 text-center border border-slate-200/80 dark:border-slate-800 space-y-3">
          <div className="w-12 h-12 rounded-2xl bg-[#FC8019]/10 text-[#FC8019] mx-auto flex items-center justify-center">
            <Cat className="w-6 h-6" />
          </div>
          <h3 className="text-base font-bold text-slate-900 dark:text-white">No suites configured yet</h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm mx-auto">
            Unlock Manager Mode (default PIN 1234) to add your first cat boarding suite.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {data?.suites.map((suite) => (
            <button
              key={suite.id}
              type="button"
              onClick={() => setSelectedSuiteId(suite.id)}
              className="group text-left bg-white dark:bg-[#161B22] rounded-2xl overflow-hidden border border-slate-200/80 dark:border-slate-800 shadow-[0_2px_10px_rgba(15,23,42,0.04)] dark:shadow-none hover:border-[#FC8019]/60 transition-all spring-press flex flex-col focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FC8019]"
            >
              {/* 4:3 Photo Proof Thumbnail or Clean Vacant Visual */}
              <div className="relative w-full aspect-[4/3] bg-slate-100 dark:bg-slate-900 overflow-hidden">
                {suite.photoUrl ? (
                  <>
                    <img
                      src={suite.photoUrl}
                      alt={suite.guestCat ? `${suite.guestCat} in ${suite.name}` : suite.name}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform duration-300"
                    />
                    <div className="absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-black/70 via-black/25 to-transparent" />
                  </>
                ) : (
                  <div className="w-full h-full flex flex-col items-center justify-center gap-2 bg-gradient-to-br from-slate-100 to-slate-200/60 dark:from-slate-800/70 dark:to-slate-900 text-slate-400 dark:text-slate-500">
                    <Cat className="w-9 h-9 text-[#FC8019]/75" />
                    <span className="text-xs font-medium">
                      {suite.status === 'Vacant' ? 'Ready for next check-in' : 'No photo proof yet'}
                    </span>
                  </div>
                )}

                <div className="absolute top-3 left-3 right-3 flex items-center justify-between gap-2">
                  <span className="px-2.5 py-1 rounded-lg bg-white/92 dark:bg-slate-950/85 backdrop-blur-sm text-[11px] font-mono font-semibold text-slate-800 dark:text-slate-200 tabular-nums">
                    {suite.id}
                  </span>
                  <span
                    className={`px-2.5 py-1 rounded-lg backdrop-blur-sm text-[11px] font-bold ${
                      suite.photoUrl
                        ? suite.status === 'Occupied'
                          ? 'bg-emerald-600/90 text-white'
                          : suite.status === 'Cleaning'
                            ? 'bg-amber-500/90 text-white'
                            : 'bg-slate-900/80 text-white'
                        : STATUS_BADGE[suite.status]
                    }`}
                  >
                    {suite.status}
                  </span>
                </div>

                {suite.photoUrl && (
                  <div className="absolute bottom-3 left-3 right-3 flex items-center justify-between text-white">
                    <span className="text-xs font-semibold truncate">
                      {suite.guestCat || 'Unassigned suite'}
                    </span>
                    {suite.aiReport && (
                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-200 shrink-0 ml-2">
                        <Sparkles className="w-3.5 h-3.5" />
                        Report ready
                      </span>
                    )}
                  </div>
                )}
              </div>

              {/* Card Body */}
              <div className="p-4 flex-1 flex flex-col justify-between gap-3 w-full">
                <div className="space-y-1.5">
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="text-base font-bold text-slate-900 dark:text-white leading-snug">
                      {suite.name}
                    </h3>
                  </div>

                  {!suite.photoUrl && (
                    <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                      {suite.guestCat || 'Vacant — ready for arrival'}
                    </p>
                  )}

                  <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed line-clamp-2">
                    {suite.careInstructions || 'Tap to add feeding schedule and comfort notes.'}
                  </p>
                </div>

                <div className="flex items-center justify-between pt-3 border-t border-slate-100 dark:border-slate-800 text-xs">
                  <span className="inline-flex items-center gap-1.5 text-slate-500 dark:text-slate-400 font-mono tabular-nums truncate">
                    <Clock className="w-3.5 h-3.5 shrink-0" />
                    <span className="font-sans font-medium text-slate-700 dark:text-slate-300">
                      {suite.lastAction || 'Checked'}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{formatRelativeTime(suite.lastCheckAt)}</span>
                  </span>

                  <span className="inline-flex items-center gap-1 font-bold text-[#FC8019] whitespace-nowrap shrink-0 ml-2">
                    <Camera className="w-3.5 h-3.5" />
                    Manage
                    <ChevronRight className="w-3.5 h-3.5" />
                  </span>
                </div>
              </div>
            </button>
          ))}
        </div>
      )}

      <SuiteDetailSheet suite={selectedSuite} onClose={() => setSelectedSuiteId(null)} />

      <BottomSheet
        open={addModalOpen}
        onClose={() => setAddModalOpen(false)}
        title="Add Boarding Suite"
        subtitle="Manager action · Creates a new suite card"
      >
        <form onSubmit={handleCreateSuite} className="space-y-3.5">
          <div>
            <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">Suite Name</label>
            <input
              type="text"
              required
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="e.g., Suite 4 • Window Hammock"
              className="mt-1 w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm focus:outline-none focus:ring-2 focus:ring-[#FC8019]"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">Initial Status</label>
              <select
                value={newStatus}
                onChange={(e) => setNewStatus(e.target.value as SuiteStatus)}
                className="mt-1 w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm focus:outline-none focus:ring-2 focus:ring-[#FC8019]"
              >
                <option value="Vacant">Vacant</option>
                <option value="Occupied">Occupied</option>
                <option value="Cleaning">Cleaning</option>
              </select>
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                Guest Cat (optional)
              </label>
              <input
                type="text"
                value={newGuestCat}
                onChange={(e) => setNewGuestCat(e.target.value)}
                placeholder="e.g., Cleo (Ragdoll)"
                className="mt-1 w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm focus:outline-none focus:ring-2 focus:ring-[#FC8019]"
              />
            </div>
          </div>

          <div>
            <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">Care Notes</label>
            <textarea
              rows={2}
              value={newNotes}
              onChange={(e) => setNewNotes(e.target.value)}
              placeholder="Sanitization or feeding preferences..."
              className="mt-1 w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm focus:outline-none focus:ring-2 focus:ring-[#FC8019]"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full min-h-[44px] py-2.5 rounded-xl bg-[#FC8019] hover:bg-[#E56E0C] text-white text-sm font-bold spring-press disabled:opacity-60"
          >
            {submitting ? 'Creating Suite...' : 'Create Suite'}
          </button>
        </form>
      </BottomSheet>
    </div>
  );
}
