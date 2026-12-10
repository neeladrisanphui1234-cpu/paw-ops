import React, { useEffect, useState } from 'react';
import { Camera, Cat, Dog, Loader2, Trash2, Upload, X } from 'lucide-react';
import type { CustomerProfile, PetProfile, PetType } from '../../types';
import { useApp } from '../../context/AppContext';
import { compressImageFile } from '../../utils/imageUtils';
import BottomSheet from '../ui/BottomSheet';

interface PetEditorSheetProps {
  open: boolean;
  onClose: () => void;
  customers: CustomerProfile[];
  defaultCustomerId?: string;
  editingPet: PetProfile | null;
}

export default function PetEditorSheet({
  open,
  onClose,
  customers,
  defaultCustomerId,
  editingPet,
}: PetEditorSheetProps) {
  const { addPet, updatePet, deletePet, addToast } = useApp();

  const [customerId, setCustomerId] = useState('');
  const [petType, setPetType] = useState<PetType>('Dog');
  const [name, setName] = useState('');
  const [breed, setBreed] = useState('');
  const [ageLabel, setAgeLabel] = useState('');
  const [weightKg, setWeightKg] = useState('');
  const [behaviour, setBehaviour] = useState('');
  const [medicalCondition, setMedicalCondition] = useState('');
  const [vaccinationName, setVaccinationName] = useState('');
  const [vaccinationDueDate, setVaccinationDueDate] = useState('');
  const [photoUrl, setPhotoUrl] = useState('');

  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    if (!open) return;
    setConfirmDelete(false);
    if (editingPet) {
      setCustomerId(editingPet.customerId);
      setPetType(editingPet.petType);
      setName(editingPet.name);
      setBreed(editingPet.breed);
      setAgeLabel(editingPet.ageLabel);
      setWeightKg(editingPet.weightKg);
      setBehaviour(editingPet.behaviour);
      setMedicalCondition(editingPet.medicalCondition);
      setVaccinationName(editingPet.vaccinationName);
      setVaccinationDueDate(editingPet.vaccinationDueDate);
      setPhotoUrl(editingPet.photoUrl);
    } else {
      setCustomerId(defaultCustomerId || customers[0]?.id || '');
      setPetType('Dog');
      setName('');
      setBreed('');
      setAgeLabel('');
      setWeightKg('');
      setBehaviour('');
      setMedicalCondition('');
      setVaccinationName('');
      setVaccinationDueDate('');
      setPhotoUrl('');
    }
  }, [open, editingPet, defaultCustomerId, customers]);

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressImageFile(file, 720, 0.76);
      setPhotoUrl(compressed);
    } catch {
      addToast('Could not read pet photo.', 'error');
    } finally {
      e.target.value = '';
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      addToast('Pet name is required.', 'error');
      return;
    }
    if (!editingPet && !customerId) {
      addToast('Please select a customer ID first.', 'error');
      return;
    }

    setSaving(true);
    try {
      const payload = {
        petType,
        name: name.trim(),
        breed: breed.trim() || 'Mixed Breed',
        ageLabel: ageLabel.trim(),
        weightKg: weightKg.trim(),
        behaviour: behaviour.trim(),
        medicalCondition: medicalCondition.trim(),
        vaccinationName: vaccinationName.trim(),
        vaccinationDueDate: vaccinationDueDate.trim(),
        photoUrl,
      };
      if (editingPet) {
        const ok = await updatePet(editingPet.id, payload);
        if (ok) onClose();
      } else {
        const created = await addPet({ customerId, ...payload });
        if (created) onClose();
      }
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!editingPet) return;
    if (!confirmDelete) {
      setConfirmDelete(true);
      return;
    }
    setSaving(true);
    try {
      await deletePet(editingPet.id);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title={editingPet ? `Edit Pet Card · ${editingPet.name}` : 'Add Pet Collector Card'}
      subtitle={
        editingPet
          ? `Linked under Customer ID ${editingPet.customerId}`
          : 'Link a new dog or cat card to an existing Customer ID.'
      }
      maxWidth="max-w-lg"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {!editingPet && (
          <label className="block space-y-1">
            <span className="text-xs font-bold text-slate-700 dark:text-slate-200">
              Customer ID *
            </span>
            <select
              required
              value={customerId}
              onChange={(e) => setCustomerId(e.target.value)}
              className="w-full min-h-[42px] px-3 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm font-semibold text-slate-900 dark:text-white focus:outline-none focus:border-[#FC8019]"
            >
              {customers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.id} — {c.name} (Visit #{c.visitCount})
                </option>
              ))}
            </select>
          </label>
        )}

        <div className="grid grid-cols-2 gap-2">
          {(['Dog', 'Cat'] as PetType[]).map((type) => (
            <button
              key={type}
              type="button"
              onClick={() => setPetType(type)}
              className={`min-h-[42px] rounded-xl text-xs font-bold inline-flex items-center justify-center gap-2 border spring-press ${
                petType === type
                  ? 'bg-[#FC8019]/12 border-[#FC8019] text-[#FC8019]'
                  : 'bg-slate-50 dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
              }`}
            >
              {type === 'Dog' ? <Dog className="w-4 h-4" /> : <Cat className="w-4 h-4" />}
              {type}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label className="block space-y-1">
            <span className="text-xs font-bold text-slate-700 dark:text-slate-200">
              Pet Name *
            </span>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Miso"
              className="w-full min-h-[42px] px-3 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-[#FC8019]"
            />
          </label>

          <label className="block space-y-1">
            <span className="text-xs font-bold text-slate-700 dark:text-slate-200">Breed</span>
            <input
              type="text"
              value={breed}
              onChange={(e) => setBreed(e.target.value)}
              placeholder="e.g. British Shorthair"
              className="w-full min-h-[42px] px-3 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-[#FC8019]"
            />
          </label>

          <label className="block space-y-1">
            <span className="text-xs font-bold text-slate-700 dark:text-slate-200">Age</span>
            <input
              type="text"
              value={ageLabel}
              onChange={(e) => setAgeLabel(e.target.value)}
              placeholder="e.g. 2 yrs"
              className="w-full min-h-[42px] px-3 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-[#FC8019]"
            />
          </label>

          <label className="block space-y-1">
            <span className="text-xs font-bold text-slate-700 dark:text-slate-200">Weight</span>
            <input
              type="text"
              value={weightKg}
              onChange={(e) => setWeightKg(e.target.value)}
              placeholder="e.g. 4.6 kg"
              className="w-full min-h-[42px] px-3 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-[#FC8019]"
            />
          </label>
        </div>

        <label className="block space-y-1">
          <span className="text-xs font-bold text-slate-700 dark:text-slate-200">
            Behaviour &amp; Handling Notes
          </span>
          <textarea
            rows={2}
            value={behaviour}
            onChange={(e) => setBehaviour(e.target.value)}
            placeholder="Temperament, socialization, grooming triggers..."
            className="w-full p-3 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-[#FC8019]"
          />
        </label>

        <label className="block space-y-1">
          <span className="text-xs font-bold text-slate-700 dark:text-slate-200">
            Medical Condition / Allergies
          </span>
          <textarea
            rows={2}
            value={medicalCondition}
            onChange={(e) => setMedicalCondition(e.target.value)}
            placeholder="Allergies, ongoing meds, diet restrictions, or 'None'"
            className="w-full p-3 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-[#FC8019]"
          />
        </label>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label className="block space-y-1">
            <span className="text-xs font-bold text-slate-700 dark:text-slate-200">
              Vaccination Name
            </span>
            <input
              type="text"
              value={vaccinationName}
              onChange={(e) => setVaccinationName(e.target.value)}
              placeholder="e.g. Rabies + FVRCP"
              className="w-full min-h-[42px] px-3 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-[#FC8019]"
            />
          </label>

          <label className="block space-y-1">
            <span className="text-xs font-bold text-slate-700 dark:text-slate-200">
              Vaccination Due Date
            </span>
            <input
              type="date"
              value={vaccinationDueDate}
              onChange={(e) => setVaccinationDueDate(e.target.value)}
              className="w-full min-h-[42px] px-3 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-[#FC8019]"
            />
          </label>
        </div>

        {/* Portrait Photo */}
        <div className="space-y-2">
          <span className="text-xs font-bold text-slate-700 dark:text-slate-200 block">
            Pet Portrait Photo
          </span>
          <div className="flex items-center gap-2.5">
            <label className="min-h-[40px] px-3.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 cursor-pointer">
              <Upload className="w-3.5 h-3.5" />
              Upload
              <input type="file" accept="image/*" onChange={handlePhotoUpload} className="hidden" />
            </label>
            <label className="min-h-[40px] px-3.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 cursor-pointer">
              <Camera className="w-3.5 h-3.5" />
              Take Photo
              <input
                type="file"
                accept="image/*"
                capture="environment"
                onChange={handlePhotoUpload}
                className="hidden"
              />
            </label>
            {photoUrl && (
              <div className="relative ml-auto">
                <img
                  src={photoUrl}
                  alt="Pet preview"
                  className="w-12 h-12 rounded-xl object-cover border border-slate-300 dark:border-slate-700"
                />
                <button
                  type="button"
                  onClick={() => setPhotoUrl('')}
                  aria-label="Remove portrait"
                  className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-slate-900 text-white flex items-center justify-center"
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            )}
          </div>
        </div>

        <div className="flex items-center justify-between gap-3 pt-2 border-t border-slate-100 dark:border-slate-800">
          {editingPet ? (
            <button
              type="button"
              onClick={handleDelete}
              disabled={saving}
              className={`min-h-[42px] px-3.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 spring-press ${
                confirmDelete
                  ? 'bg-red-600 text-white'
                  : 'bg-red-500/10 text-red-600 dark:text-red-400 hover:bg-red-500/20'
              }`}
            >
              <Trash2 className="w-3.5 h-3.5" />
              {confirmDelete ? 'Confirm Remove' : 'Remove Card'}
            </button>
          ) : (
            <div />
          )}

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[42px] px-4 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-bold spring-press"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="min-h-[42px] px-5 rounded-xl bg-[#FC8019] hover:bg-[#E56E0C] disabled:opacity-60 text-white text-xs font-extrabold inline-flex items-center gap-1.5 spring-press shadow-sm"
            >
              {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              {editingPet ? 'Save Card' : 'Create Pet Card'}
            </button>
          </div>
        </div>
      </form>
    </BottomSheet>
  );
}
