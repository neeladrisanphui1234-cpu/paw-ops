import { PackagePlus, IdCard, ArrowLeftRight } from 'lucide-react';
import BottomSheet from '../ui/BottomSheet';

interface QuickActionDrawerProps {
  open: boolean;
  onClose: () => void;
  onAddItem: () => void;
  onOpenClients: () => void;
  onOpenHandover: () => void;
}

export default function QuickActionDrawer({
  open,
  onClose,
  onAddItem,
  onOpenClients,
  onOpenHandover,
}: QuickActionDrawerProps) {
  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title="Quick Ops Action"
      subtitle="Jump straight to common floor actions"
      maxWidth="max-w-md"
    >
      <div className="grid grid-cols-3 gap-3">
        <button
          type="button"
          onClick={() => {
            onClose();
            onAddItem();
          }}
          className="flex flex-col items-center justify-center gap-2.5 p-4 rounded-2xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-[#FC8019] spring-press"
        >
          <div className="w-11 h-11 rounded-2xl bg-[#FC8019]/15 text-[#FC8019] flex items-center justify-center">
            <PackagePlus className="w-5 h-5" />
          </div>
          <span className="text-xs font-bold text-slate-900 dark:text-white whitespace-nowrap">
            Add SKU
          </span>
        </button>

        <button
          type="button"
          onClick={() => {
            onClose();
            onOpenClients();
          }}
          className="flex flex-col items-center justify-center gap-2.5 p-4 rounded-2xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-[#FC8019] spring-press"
        >
          <div className="w-11 h-11 rounded-2xl bg-indigo-500/15 text-indigo-600 dark:text-indigo-400 flex items-center justify-center">
            <IdCard className="w-5 h-5" />
          </div>
          <span className="text-xs font-bold text-slate-900 dark:text-white whitespace-nowrap">
            Clients
          </span>
        </button>

        <button
          type="button"
          onClick={() => {
            onClose();
            onOpenHandover();
          }}
          className="flex flex-col items-center justify-center gap-2.5 p-4 rounded-2xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-[#FC8019] spring-press"
        >
          <div className="w-11 h-11 rounded-2xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
            <ArrowLeftRight className="w-5 h-5" />
          </div>
          <span className="text-xs font-bold text-slate-900 dark:text-white whitespace-nowrap">
            Handover
          </span>
        </button>
      </div>
    </BottomSheet>
  );
}
