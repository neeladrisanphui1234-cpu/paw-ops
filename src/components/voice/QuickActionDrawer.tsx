import { Camera, Mic } from 'lucide-react';
import BottomSheet from '../ui/BottomSheet';

interface QuickActionDrawerProps {
  open: boolean;
  onClose: () => void;
  onSnapItem: () => void;
  onVoiceLog: () => void;
}

export default function QuickActionDrawer({
  open,
  onClose,
  onSnapItem,
  onVoiceLog,
}: QuickActionDrawerProps) {
  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title="Quick Ops Action"
      subtitle="Camera inventory scan or hands-free voice update"
      maxWidth="max-w-sm"
    >
      <div className="grid grid-cols-2 gap-3">
        <button
          type="button"
          onClick={() => {
            onClose();
            onSnapItem();
          }}
          className="flex flex-col items-center justify-center gap-2.5 p-5 rounded-2xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-[#FC8019] spring-press"
        >
          <div className="w-12 h-12 rounded-2xl bg-[#FC8019]/15 text-[#FC8019] flex items-center justify-center">
            <Camera className="w-6 h-6" />
          </div>
          <span className="text-xs font-bold text-slate-900 dark:text-white whitespace-nowrap">
            Snap Shelf Item
          </span>
        </button>

        <button
          type="button"
          onClick={() => {
            onClose();
            onVoiceLog();
          }}
          className="flex flex-col items-center justify-center gap-2.5 p-5 rounded-2xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-[#FC8019] spring-press"
        >
          <div className="w-12 h-12 rounded-2xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
            <Mic className="w-6 h-6" />
          </div>
          <span className="text-xs font-bold text-slate-900 dark:text-white whitespace-nowrap">
            Voice Log
          </span>
        </button>
      </div>
    </BottomSheet>
  );
}
