import React, { useRef, useState } from 'react';
import { Camera, Sparkles, Loader2, Check } from 'lucide-react';
import BottomSheet from '../ui/BottomSheet';
import { useApp } from '../../context/AppContext';
import type { InventoryCategory } from '../../types';
import { compressImageFile } from '../../utils/imageUtils';

const CATEGORIES: InventoryCategory[] = [
  'Cat Food',
  'Litter',
  'Grooming',
  'Boarding Gear',
  'Accessories',
];

interface SnapItemSheetProps {
  open: boolean;
  onClose: () => void;
}

export default function SnapItemSheet({ open, onClose }: SnapItemSheetProps) {
  const { addInventoryItem, addToast } = useApp();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [photoUrl, setPhotoUrl] = useState('');
  const [name, setName] = useState('');
  const [category, setCategory] = useState<InventoryCategory>('Cat Food');
  const [stock, setStock] = useState('5');
  const [minThreshold, setMinThreshold] = useState('3');
  const [analyzing, setAnalyzing] = useState(false);
  const [saving, setSaving] = useState(false);

  const handleCapture = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressImageFile(file, 720, 0.78);
      setPhotoUrl(compressed);
      setAnalyzing(true);

      const res = await fetch('/api/ai/identify-item', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ imageBase64: compressed }),
      });
      const json = (await res.json()) as {
        name?: string;
        category?: InventoryCategory;
        suggestedMinThreshold?: number;
        error?: string;
      };
      if (!res.ok) throw new Error(json.error || 'Could not identify shelf item.');

      if (json.name) setName(json.name);
      if (json.category && CATEGORIES.includes(json.category)) setCategory(json.category);
      if (json.suggestedMinThreshold) setMinThreshold(String(json.suggestedMinThreshold));
      addToast('AI identified product details and reorder level');
    } catch (err) {
      addToast(err instanceof Error ? err.message : 'Auto-identification failed', 'error');
    } finally {
      setAnalyzing(false);
      e.target.value = '';
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || saving) return;
    setSaving(true);
    const ok = await addInventoryItem({
      name: name.trim(),
      category,
      stock: Math.max(0, Math.floor(Number(stock) || 0)),
      minThreshold: Math.max(1, Math.floor(Number(minThreshold) || 1)),
      photoUrl,
    });
    setSaving(false);
    if (ok) {
      setPhotoUrl('');
      setName('');
      setCategory('Cat Food');
      setStock('5');
      setMinThreshold('3');
      onClose();
    }
  };

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title="Snap Shelf Item"
      subtitle="Photograph any retail product or boarding equipment to auto-fill SKU fields"
    >
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={handleCapture}
      />

      <button
        type="button"
        onClick={() => fileInputRef.current?.click()}
        className="w-full h-40 rounded-2xl border-2 border-dashed border-slate-300 dark:border-slate-700 hover:border-[#FC8019] bg-slate-50 dark:bg-slate-900 flex flex-col items-center justify-center gap-2 overflow-hidden relative spring-press"
      >
        {photoUrl ? (
          <>
            <img src={photoUrl} alt="Captured shelf item" className="w-full h-full object-cover" />
            <span className="absolute bottom-2.5 right-2.5 px-3 py-1.5 rounded-lg bg-slate-950/75 text-white text-[11px] font-bold inline-flex items-center gap-1.5 backdrop-blur-sm">
              <Camera className="w-3.5 h-3.5" />
              Retake Photo
            </span>
          </>
        ) : (
          <>
            <div className="w-12 h-12 rounded-2xl bg-[#FC8019]/15 text-[#FC8019] flex items-center justify-center">
              <Camera className="w-6 h-6" />
            </div>
            <span className="text-xs font-bold text-slate-800 dark:text-slate-200">
              Tap to Capture or Upload Item Photo
            </span>
            <span className="text-[11px] text-slate-500 dark:text-slate-400">
              Auto-detects name, category, and minimum reorder threshold
            </span>
          </>
        )}
      </button>

      {analyzing && (
        <div className="flex items-center gap-2 text-xs font-semibold text-[#FC8019] bg-[#FC8019]/10 px-3.5 py-2.5 rounded-xl">
          <Loader2 className="w-4 h-4 animate-spin shrink-0" />
          <Sparkles className="w-4 h-4 shrink-0" />
          <span>Analyzing product photo with Gemini...</span>
        </div>
      )}

      <form onSubmit={handleSave} className="space-y-3">
        <div>
          <label className="text-xs font-semibold text-slate-500 dark:text-slate-400">
            Product / Equipment Name
          </label>
          <input
            type="text"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g., Tofu Clumping Cat Litter (6L)"
            className="mt-1 w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm focus:outline-none focus:ring-2 focus:ring-[#FC8019]"
          />
        </div>

        <div>
          <label className="text-xs font-semibold text-slate-500 dark:text-slate-400">Category</label>
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value as InventoryCategory)}
            className="mt-1 w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm focus:outline-none focus:ring-2 focus:ring-[#FC8019]"
          >
            {CATEGORIES.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              Current Stock
            </label>
            <input
              type="number"
              min={0}
              value={stock}
              onChange={(e) => setStock(e.target.value)}
              className="mt-1 w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-[#FC8019]"
            />
          </div>
          <div>
            <label className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              Min Reorder Threshold
            </label>
            <input
              type="number"
              min={1}
              value={minThreshold}
              onChange={(e) => setMinThreshold(e.target.value)}
              className="mt-1 w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-[#FC8019]"
            />
          </div>
        </div>

        <button
          type="submit"
          disabled={saving || analyzing}
          className="w-full min-h-[44px] py-2.5 rounded-xl bg-[#FC8019] hover:bg-[#E56E0C] text-white text-sm font-bold inline-flex items-center justify-center gap-1.5 spring-press disabled:opacity-60"
        >
          <Check className="w-4 h-4" />
          {saving ? 'Saving SKU...' : 'Save to Shelf Stock'}
        </button>
      </form>
    </BottomSheet>
  );
}
