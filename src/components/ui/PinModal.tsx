import React, { useState } from 'react';
import { ShieldCheck, Delete, KeyRound, Loader2, Download, FolderUp } from 'lucide-react';
import BottomSheet from './BottomSheet';
import DriveBackupModal from './DriveBackupModal';
import { useApp } from '../../context/AppContext';
import { exportAllPawOpsCsv } from '../../utils/csvExport';

interface PinModalProps {
  open: boolean;
  onClose: () => void;
}

export default function PinModal({ open, onClose }: PinModalProps) {
  const { data, isAdmin, unlockAdmin, lockAdmin, changeAdminPin, addToast } = useApp();
  const [pin, setPin] = useState('');
  const [newPin, setNewPin] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [driveModalOpen, setDriveModalOpen] = useState(false);

  const handleClose = () => {
    setPin('');
    setNewPin('');
    setError('');
    onClose();
  };

  const handleDigit = async (digit: string) => {
    if (submitting || pin.length >= 4) return;
    setError('');
    const nextPin = pin + digit;
    setPin(nextPin);

    if (nextPin.length === 4) {
      setSubmitting(true);
      const result = await unlockAdmin(nextPin);
      setSubmitting(false);
      if (result.ok) {
        setPin('');
        onClose();
      } else {
        setError(result.error || 'Incorrect PIN. Default is 1234.');
        window.setTimeout(() => setPin(''), 320);
      }
    }
  };

  const handleUpdatePin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!/^\d{4}$/.test(newPin)) {
      setError('New PIN must be exactly 4 digits.');
      return;
    }
    setSubmitting(true);
    const result = await changeAdminPin(newPin);
    setSubmitting(false);
    if (result.ok) {
      setNewPin('');
      setError('');
    } else {
      setError(result.error || 'Could not update PIN.');
    }
  };

  const handleExportCsv = () => {
    if (!data) {
      addToast('Operations data is still loading', 'info');
      return;
    }
    const res = exportAllPawOpsCsv(data);
    addToast(`Downloaded ${res.fileCount} Excel CSV spreadsheets`);
  };

  return (
    <>
      <BottomSheet
        open={open}
        onClose={handleClose}
        title={isAdmin ? 'Manager / Admin Settings' : 'Unlock Manager / Admin Mode'}
        subtitle={
          isAdmin
            ? 'Proxy logging, Excel/CSV data export, Google Drive backup, and PIN settings'
            : 'Enter 4-digit Manager PIN (default: 1234)'
        }
        maxWidth="max-w-sm"
      >
        {isAdmin ? (
          <div className="space-y-4">
            <div className="flex items-center gap-3 p-3.5 rounded-xl bg-[#FC8019]/10 text-[#FC8019]">
              <ShieldCheck className="w-5 h-5 shrink-0" />
              <span className="text-sm font-semibold">
                Manager privileges &amp; proxy logging are active.
              </span>
            </div>

            {/* Owner Data Exports */}
            <div className="space-y-2 pt-1">
              <p className="text-xs font-bold text-slate-700 dark:text-slate-200">
                Owner Data &amp; Code Backup
              </p>
              <button
                type="button"
                onClick={handleExportCsv}
                className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center justify-center gap-2 spring-press"
              >
                <Download className="w-4 h-4" />
                Export All Data (CSV)
              </button>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  setDriveModalOpen(true);
                }}
                className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-bold inline-flex items-center justify-center gap-2 spring-press"
              >
                <FolderUp className="w-4 h-4 text-[#FC8019]" />
                Save Code &amp; Logic Files to Drive
              </button>
            </div>

            <form onSubmit={handleUpdatePin} className="space-y-2.5 pt-2 border-t border-slate-100 dark:border-slate-800">
              <label className="text-xs font-semibold text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
                <KeyRound className="w-3.5 h-3.5 text-[#FC8019]" />
                Change 4-Digit Manager PIN
              </label>
              <div className="flex gap-2">
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={4}
                  value={newPin}
                  onChange={(e) => setNewPin(e.target.value.replace(/\D/g, ''))}
                  placeholder="New 4 digits"
                  className="flex-1 px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm font-mono tracking-widest focus:outline-none focus:ring-2 focus:ring-[#FC8019]"
                />
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-4 py-2.5 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-bold whitespace-nowrap spring-press disabled:opacity-60"
                >
                  Save PIN
                </button>
              </div>
              {error && <p className="text-xs text-red-600 dark:text-red-400 font-medium">{error}</p>}
            </form>

            <button
              type="button"
              onClick={async () => {
                await lockAdmin();
                handleClose();
              }}
              className="w-full min-h-[44px] py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 spring-press"
            >
              Switch to Staff Mode
            </button>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="flex justify-center gap-3 py-2" aria-label="PIN entry dots">
              {[0, 1, 2, 3].map((idx) => (
                <div
                  key={idx}
                  className={`w-12 h-13 rounded-xl border-2 flex items-center justify-center text-xl font-bold font-mono transition-colors ${
                    pin.length > idx
                      ? 'border-[#FC8019] bg-[#FC8019]/10 text-[#FC8019]'
                      : 'border-slate-200 dark:border-slate-700 text-slate-300'
                  }`}
                >
                  {submitting && idx === 3 ? (
                    <Loader2 className="w-4 h-4 animate-spin text-[#FC8019]" />
                  ) : pin.length > idx ? (
                    '•'
                  ) : (
                    ''
                  )}
                </div>
              ))}
            </div>

            {error && (
              <p className="text-center text-xs text-red-600 dark:text-red-400 font-semibold">{error}</p>
            )}

            <div className="grid grid-cols-3 gap-2.5">
              {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((digit) => (
                <button
                  key={digit}
                  type="button"
                  disabled={submitting}
                  onClick={() => handleDigit(digit)}
                  className="min-h-[48px] rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-lg font-bold font-mono text-slate-900 dark:text-white spring-press"
                >
                  {digit}
                </button>
              ))}
              <div />
              <button
                type="button"
                disabled={submitting}
                onClick={() => handleDigit('0')}
                className="min-h-[48px] rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-lg font-bold font-mono text-slate-900 dark:text-white spring-press"
              >
                0
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => setPin((prev) => prev.slice(0, -1))}
                className="min-h-[48px] rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 flex items-center justify-center text-slate-600 dark:text-slate-300 spring-press"
                aria-label="Backspace"
              >
                <Delete className="w-5 h-5" />
              </button>
            </div>
          </div>
        )}
      </BottomSheet>

      <DriveBackupModal open={driveModalOpen} onClose={() => setDriveModalOpen(false)} />
    </>
  );
}
