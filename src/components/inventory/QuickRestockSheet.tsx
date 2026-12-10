import React, { useEffect, useState } from 'react';
import { Package, PackagePlus, Check, ArrowRight } from 'lucide-react';
import BottomSheet from '../ui/BottomSheet';
import { useApp } from '../../context/AppContext';
import type { InventoryItem } from '../../types';

interface QuickRestockSheetProps {
  item: InventoryItem | null;
  onClose: () => void;
}

function getSuggestedDeliveryQty(item: InventoryItem): number {
  const deficit = Math.max(0, item.minThreshold * 2 - item.stock);
  return Math.max(5, deficit);
}

export default function QuickRestockSheet({ item, onClose }: QuickRestockSheetProps) {
  const { adjustStock, addToast } = useApp();
  const [quantity, setQuantity] = useState('5');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (item) {
      setQuantity(String(getSuggestedDeliveryQty(item)));
    }
  }, [item]);

  if (!item) return null;

  const parsedQty = Math.max(0, Math.min(500, Math.floor(Number(quantity) || 0)));
  const projectedTotal = item.stock + parsedQty;
  const clearsLowStock = item.stock <= item.minThreshold && projectedTotal > item.minThreshold;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (parsedQty < 1 || submitting) return;
    setSubmitting(true);
    await adjustStock(item.id, parsedQty);
    setSubmitting(false);
    addToast(`Restocked +${parsedQty} units of ${item.name}`);
    onClose();
  };

  return (
    <BottomSheet
      open={Boolean(item)}
      onClose={onClose}
      title="Quick Restock Delivery"
      subtitle={`${item.id} · ${item.category}`}
      maxWidth="max-w-md"
    >
      {/* Pre-filled SKU Summary */}
      <div className="flex items-center gap-3.5 pb-3 border-b border-slate-100 dark:border-slate-800">
        <div className="w-14 h-14 rounded-xl bg-slate-100 dark:bg-slate-900 overflow-hidden flex items-center justify-center shrink-0 border border-slate-200/70 dark:border-slate-800">
          {item.photoUrl ? (
            <img
              src={item.photoUrl}
              alt={item.name}
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
          ) : (
            <Package className="w-6 h-6 text-slate-400" />
          )}
        </div>

        <div className="min-w-0 flex-1 space-y-0.5">
          <h4 className="text-sm font-bold text-slate-900 dark:text-white leading-snug truncate">
            {item.name}
          </h4>
          <p className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
            Current: <span className="font-bold text-slate-800 dark:text-slate-200">{item.stock}</span>
            {' · '}Min Threshold: <span className="font-bold">{item.minThreshold}</span>
          </p>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="space-y-2">
          <label
            htmlFor="restock-qty-input"
            className="text-xs font-semibold text-slate-600 dark:text-slate-300 flex items-center justify-between"
          >
            <span>Units Delivered</span>
            <span className="font-normal text-slate-400">Suggested based on reorder level</span>
          </label>

          <input
            id="restock-qty-input"
            type="number"
            min={1}
            max={500}
            required
            value={quantity}
            onChange={(e) => setQuantity(e.target.value)}
            className="w-full min-h-[48px] px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-lg font-extrabold font-mono tabular-nums text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#FC8019]"
          />

          {/* Quick Delivery Quantity Presets */}
          <div className="grid grid-cols-4 gap-2 pt-0.5">
            {[5, 10, 15, 25].map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => setQuantity(String(preset))}
                className={`min-h-[40px] rounded-xl text-xs font-bold font-mono tabular-nums border transition-colors spring-press ${
                  parsedQty === preset
                    ? 'bg-[#FC8019]/12 border-[#FC8019] text-[#FC8019]'
                    : 'bg-slate-50 dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:border-slate-300 dark:hover:border-slate-600'
                }`}
              >
                +{preset}
              </button>
            ))}
          </div>
        </div>

        {/* Live Projected Stock Summary */}
        <div className="flex items-center justify-between gap-3 px-4 py-3 rounded-xl bg-slate-50 dark:bg-slate-900/75 border border-slate-200/70 dark:border-slate-800">
          <div className="space-y-0.5">
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              Updated Shelf Count
            </span>
            {clearsLowStock && (
              <p className="text-[11px] font-bold text-emerald-600 dark:text-emerald-400">
                Clears low-stock alert
              </p>
            )}
          </div>
          <div className="flex items-center gap-2 font-mono tabular-nums">
            <span className="text-sm font-semibold text-slate-400">{item.stock}</span>
            <ArrowRight className="w-3.5 h-3.5 text-slate-400" />
            <span className="text-lg font-extrabold text-slate-900 dark:text-white">
              {projectedTotal}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap spring-press"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={parsedQty < 1 || submitting}
            className="flex-1 min-h-[44px] px-4 py-2.5 rounded-xl bg-[#FC8019] hover:bg-[#E56E0C] text-white text-sm font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap spring-press disabled:opacity-50"
          >
            {submitting ? (
              'Updating Stock...'
            ) : (
              <>
                <PackagePlus className="w-4 h-4" />
                <Check className="w-4 h-4" />
                Add +{parsedQty} Units
              </>
            )}
          </button>
        </div>
      </form>
    </BottomSheet>
  );
}
