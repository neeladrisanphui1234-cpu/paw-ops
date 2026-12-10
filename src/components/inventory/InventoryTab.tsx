import React, { useRef, useState } from 'react';
import {
  Search,
  Camera,
  Package,
  Minus,
  Plus,
  Check,
  AlertTriangle,
  ClipboardCheck,
  Trash2,
  RefreshCw,
  PackagePlus,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { compressImageFile } from '../../utils/imageUtils';
import { formatRelativeTime } from '../../utils/timeUtils';
import SkeletonCard from '../ui/SkeletonCard';
import SnapItemSheet from './SnapItemSheet';
import StockLevelsChart from './StockLevelsChart';
import QuickRestockSheet from './QuickRestockSheet';

interface InventoryTabProps {
  searchInputRef: React.RefObject<HTMLInputElement | null>;
  snapOpen: boolean;
  setSnapOpen: (open: boolean) => void;
}

export default function InventoryTab({ searchInputRef, snapOpen, setSnapOpen }: InventoryTabProps) {
  const {
    data,
    loading,
    darkMode,
    isAdmin,
    adjustStock,
    verifyInventoryItem,
    updateInventoryPhoto,
    updateInventoryThreshold,
    deleteInventoryItem,
    addToast,
  } = useApp();

  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<'All' | 'Low Stock'>('All');
  const [auditMode, setAuditMode] = useState(false);
  const [retakeTargetId, setRetakeTargetId] = useState<string | null>(null);
  const [restockItemId, setRestockItemId] = useState<string | null>(null);
  const retakeFileRef = useRef<HTMLInputElement | null>(null);

  const restockItem = (data?.inventory || []).find((i) => i.id === restockItemId) || null;

  const items = (data?.inventory || []).filter((item) => {
    const q = query.trim().toLowerCase();
    const matchesSearch =
      !q ||
      item.name.toLowerCase().includes(q) ||
      item.id.toLowerCase().includes(q) ||
      item.category.toLowerCase().includes(q);
    const matchesFilter = filter === 'All' || item.stock <= item.minThreshold;
    return matchesSearch && matchesFilter;
  });

  const handleRetakePhoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !retakeTargetId) return;
    try {
      const compressed = await compressImageFile(file, 680, 0.78);
      await updateInventoryPhoto(retakeTargetId, compressed);
    } catch {
      addToast('Could not process replacement photo', 'error');
    } finally {
      setRetakeTargetId(null);
      e.target.value = '';
    }
  };

  if (loading) {
    return (
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        <SkeletonCard />
        <SkeletonCard />
        <SkeletonCard />
        <SkeletonCard />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <input
        ref={retakeFileRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={handleRetakePhoto}
      />

      {/* Sticky Search, Filter & Audit Toolbar */}
      <div className="sticky top-[56px] lg:top-[57px] z-20 -mx-4 px-4 lg:-mx-6 lg:px-6 py-3 bg-[#F7F8FA]/95 dark:bg-[#0D1117]/95 backdrop-blur-md border-b border-slate-200/60 dark:border-slate-800/80 space-y-2.5">
        <div className="flex gap-2">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              ref={searchInputRef}
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search SKU, cat food, litter, gear... (Press /)"
              className="w-full min-h-[44px] pl-10 pr-4 py-2 rounded-xl bg-white dark:bg-[#161B22] border border-slate-200 dark:border-slate-800 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#FC8019]"
            />
          </div>

          <button
            type="button"
            onClick={() => setSnapOpen(true)}
            className="min-h-[44px] inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#FC8019] hover:bg-[#E56E0C] text-white text-xs font-bold shadow-sm whitespace-nowrap shrink-0 spring-press"
          >
            <Camera className="w-4 h-4" />
            <span>Snap Item</span>
          </button>
        </div>

        <div className="flex items-center justify-between gap-2">
          <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-slate-200/70 dark:bg-slate-800/80">
            {(['All', 'Low Stock'] as const).map((chip) => (
              <button
                key={chip}
                type="button"
                onClick={() => setFilter(chip)}
                className={`min-h-[34px] px-3.5 py-1 rounded-lg text-xs font-bold whitespace-nowrap transition-colors spring-press ${
                  filter === chip
                    ? 'bg-white dark:bg-[#161B22] text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {chip}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setAuditMode((v) => !v)}
            className={`min-h-[38px] inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-bold border whitespace-nowrap transition-colors spring-press ${
              auditMode
                ? 'bg-[#FC8019]/12 border-[#FC8019] text-[#FC8019]'
                : 'bg-white dark:bg-[#161B22] border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300'
            }`}
          >
            <ClipboardCheck className="w-4 h-4" />
            {auditMode ? 'Audit Mode On' : 'Audit Mode'}
          </button>
        </div>
      </div>

      {/* Stock Levels Overview Bar Chart */}
      <StockLevelsChart items={items} darkMode={darkMode} />

      {/* Product Grid */}
      {items.length === 0 ? (
        <div className="bg-white dark:bg-[#161B22] rounded-2xl p-8 text-center border border-slate-200/80 dark:border-slate-800 space-y-2">
          <Package className="w-8 h-8 text-slate-400 mx-auto" />
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">No matching shelf items</h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Try clearing your filter or use Snap Item to photograph and register a new SKU.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {items.map((item) => {
            const isLow = item.stock <= item.minThreshold;
            return (
              <div
                key={item.id}
                className="bg-white dark:bg-[#161B22] rounded-2xl p-4 border border-slate-200/80 dark:border-slate-800 shadow-[0_2px_10px_rgba(15,23,42,0.04)] dark:shadow-none flex flex-col justify-between gap-4"
              >
                <div className="flex items-start gap-3.5">
                  <div className="w-20 h-20 rounded-xl bg-slate-100 dark:bg-slate-900 overflow-hidden flex items-center justify-center shrink-0 border border-slate-200/60 dark:border-slate-800">
                    {item.photoUrl ? (
                      <img
                        src={item.photoUrl}
                        alt={item.name}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <Package className="w-7 h-7 text-slate-400" />
                    )}
                  </div>

                  <div className="flex-1 min-w-0 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400 truncate">
                        {item.id} · {item.category}
                      </span>
                      {isLow && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-red-500/15 text-red-600 dark:text-red-400 text-[11px] font-bold shrink-0">
                          <AlertTriangle className="w-3 h-3" />
                          Low Stock
                        </span>
                      )}
                    </div>

                    <h3 className="text-sm font-bold text-slate-900 dark:text-white leading-snug line-clamp-2">
                      {item.name}
                    </h3>

                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-1">
                      <button
                        type="button"
                        onClick={() => setRestockItemId(item.id)}
                        className="inline-flex items-center gap-1 text-xs font-bold text-[#FC8019] hover:text-[#E56E0C] py-0.5 whitespace-nowrap"
                      >
                        <PackagePlus className="w-3.5 h-3.5" />
                        Quick Restock
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setRetakeTargetId(item.id);
                          retakeFileRef.current?.click();
                        }}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-slate-500 dark:text-slate-400 hover:text-[#FC8019] py-0.5 whitespace-nowrap"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                        Retake Photo
                      </button>

                      {isAdmin && (
                        <button
                          type="button"
                          onClick={() => deleteInventoryItem(item.id)}
                          className="inline-flex items-center gap-1 text-xs font-semibold text-red-600 dark:text-red-400 hover:underline py-0.5 whitespace-nowrap"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          Delete
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                {/* Footer Controls: Reorder Threshold + Stock Steppers or Audit Verify */}
                <div className="flex items-center justify-between gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
                  <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                    <span>Min</span>
                    {isAdmin ? (
                      <input
                        type="number"
                        min={1}
                        max={99}
                        value={item.minThreshold}
                        onChange={(e) => {
                          const next = Math.max(1, Number(e.target.value) || 1);
                          updateInventoryThreshold(item.id, next);
                        }}
                        aria-label={`Minimum reorder threshold for ${item.name}`}
                        className="w-14 px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs font-mono font-bold tabular-nums text-slate-900 dark:text-white"
                      />
                    ) : (
                      <span className="font-mono font-bold tabular-nums text-slate-700 dark:text-slate-200">
                        {item.minThreshold}
                      </span>
                    )}
                  </div>

                  {auditMode ? (
                    <button
                      type="button"
                      onClick={() => verifyInventoryItem(item.id)}
                      className="min-h-[44px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-700 dark:text-emerald-300 text-xs font-bold whitespace-nowrap spring-press"
                    >
                      <Check className="w-4 h-4" />
                      Verify ({item.stock}) · {formatRelativeTime(item.verifiedAt)}
                    </button>
                  ) : (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => adjustStock(item.id, -1)}
                        disabled={item.stock === 0}
                        className="min-w-[44px] min-h-[44px] rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 flex items-center justify-center text-slate-700 dark:text-slate-200 disabled:opacity-40 spring-press"
                        aria-label={`Decrease stock for ${item.name}`}
                      >
                        <Minus className="w-4 h-4" />
                      </button>
                      <span
                        className={`w-10 text-center text-base font-extrabold font-mono tabular-nums ${
                          isLow ? 'text-red-600 dark:text-red-400' : 'text-slate-900 dark:text-white'
                        }`}
                      >
                        {item.stock}
                      </span>
                      <button
                        type="button"
                        onClick={() => adjustStock(item.id, 1)}
                        className="min-w-[44px] min-h-[44px] rounded-xl bg-[#FC8019]/15 hover:bg-[#FC8019]/25 flex items-center justify-center text-[#FC8019] spring-press"
                        aria-label={`Increase stock for ${item.name}`}
                      >
                        <Plus className="w-4 h-4" />
                      </button>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      <SnapItemSheet open={snapOpen} onClose={() => setSnapOpen(false)} />
      <QuickRestockSheet item={restockItem} onClose={() => setRestockItemId(null)} />
    </div>
  );
}
