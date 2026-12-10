import React, { useEffect, useState } from 'react';
import { Camera, Cat, Dog, Loader2, Trash2, Upload, X } from 'lucide-react';
import type { CustomerProfile, PetType } from '../../types';
import { useApp } from '../../context/AppContext';
import { compressImageFile } from '../../utils/imageUtils';
import BottomSheet from '../ui/BottomSheet';

interface CustomerEditorSheetProps {
  open: boolean;
  onClose: () => void;
  editingCustomer: CustomerProfile | null;
  linkedPetCount?: number;
}

export default function CustomerEditorSheet({
  open,
  onClose,
  editingCustomer,
  linkedPetCount = 0,
}: CustomerEditorSheetProps) {
  const { addCustomer, updateCustomer, deleteCustomer, addToast } = useApp();

  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [visitCount, setVisitCount] = useState('1');
  const [emergencyVetName, setEmergencyVetName] = useState('');
  const [emergencyVetPhone, setEmergencyVetPhone] = useState('');
  const [notes, setNotes] = useState('');

  // Optional first pet (create mode)
  const [includeFirstPet, setIncludeFirstPet] = useState(true);
  const [petType, setPetType] = useState<PetType>('Dog');
  const [petName, setPetName] = useState('');
  const [petBreed, setPetBreed] = useState('');
  const [petAge, setPetAge] = useState('');
  const [petWeight, setPetWeight] = useState('');
  const [petBehaviour, setPetBehaviour] = useState('');
  const [petMedical, setPetMedical] = useState('');
  const [petVaxName, setPetVaxName] = useState('');
  const [petVaxDue, setPetVaxDue] = useState('');
  const [petPhoto, setPetPhoto] = useState('');

  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    if (!open) return;
    setConfirmDelete(false);
    if (editingCustomer) {
      setName(editingCustomer.name);
      setPhone(editingCustomer.phone);
      setEmail(editingCustomer.email);
      setVisitCount(String(editingCustomer.visitCount));
      setEmergencyVetName(editingCustomer.emergencyVetName);
      setEmergencyVetPhone(editingCustomer.emergencyVetPhone);
      setNotes(editingCustomer.notes);
      setIncludeFirstPet(false);
    } else {
      setName('');
      setPhone('');
      setEmail('');
      setVisitCount('1');
      setEmergencyVetName('');
      setEmergencyVetPhone('');
      setNotes('');
      setIncludeFirstPet(true);
      setPetType('Dog');
      setPetName('');
      setPetBreed('');
      setPetAge('');
      setPetWeight('');
      setPetBehaviour('');
      setPetMedical('');
      setPetVaxName('');
      setPetVaxDue('');
      setPetPhoto('');
    }
  }, [open, editingCustomer]);

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressImageFile(file, 720, 0.76);
      setPetPhoto(compressed);
    } catch {
      addToast('Could not read pet photo.', 'error');
    } finally {
      e.target.value = '';
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      addToast('Customer name is required.', 'error');
      return;
    }
    if (!editingCustomer && includeFirstPet && !petName.trim()) {
      addToast('Enter a pet name or uncheck "Create first pet card".', 'error');
      return;
    }

    setSaving(true);
    try {
      const parsedVisits = Math.max(0, Math.min(10000, Math.round(Number(visitCount) || 0)));
      const customerPayload = {
        name: name.trim(),
        phone: phone.trim(),
        email: email.trim(),
        visitCount: parsedVisits,
        emergencyVetName: emergencyVetName.trim(),
        emergencyVetPhone: emergencyVetPhone.trim(),
        notes: notes.trim(),
      };

      if (editingCustomer) {
        const ok = await updateCustomer(editingCustomer.id, customerPayload);
        if (ok) onClose();
      } else {
        const initialPet = includeFirstPet
          ? {
              petType,
              name: petName.trim(),
              breed: petBreed.trim() || 'Mixed Breed',
              ageLabel: petAge.trim(),
              weightKg: petWeight.trim(),
              behaviour: petBehaviour.trim(),
              medicalCondition: petMedical.trim(),
              vaccinationName: petVaxName.trim(),
              vaccinationDueDate: petVaxDue.trim(),
              photoUrl: petPhoto,
            }
          : null;
        const created = await addCustomer(customerPayload, initialPet);
        if (created) onClose();
      }
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!editingCustomer) return;
    if (!confirmDelete) {
      setConfirmDelete(true);
      return;
    }
    setSaving(true);
    try {
      await deleteCustomer(editingCustomer.id);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title={editingCustomer ? `Edit Customer · ${editingCustomer.id}` : 'Register New Customer'}
      subtitle={
        editingCustomer
          ? 'Customer ID is permanent. Linked pets share this visit counter.'
          : 'Auto-assigns the next sequential Customer ID (PAW-xxxx).'
      }
      maxWidth="max-w-xl"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label className="block space-y-1 sm:col-span-2">
            <span className="text-xs font-bold text-slate-700 dark:text-slate-200">
              Owner Full Name *
            </span>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Ananya Rao"
              className="w-full min-h-[42px] px-3 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-[#FC8019]"
            />
          </label>

          <label className="block space-y-1">
            <span className="text-xs font-bold text-slate-700 dark:text-slate-200">
              Phone (WhatsApp)
            </span>
            <input
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="+91 98201 44510"
              className="w-full min-h-[42px] px-3 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-[#FC8019]"
            />
          </label>

          <label className="block space-y-1">
            <span className="text-xs font-bold text-slate-700 dark:text-slate-200">Email</span>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="owner@example.com"
              className="w-full min-h-[42px] px-3 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-[#FC8019]"
            />
          </label>

          <label className="block space-y-1">
            <span className="text-xs font-bold text-slate-700 dark:text-slate-200">
              Emergency Vet Clinic
            </span>
            <input
              type="text"
              value={emergencyVetName}
              onChange={(e) => setEmergencyVetName(e.target.value)}
              placeholder="Cessna Lifeline Vet"
              className="w-full min-h-[42px] px-3 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-[#FC8019]"
            />
          </label>

          <label className="block space-y-1">
            <span className="text-xs font-bold text-slate-700 dark:text-slate-200">
              Emergency Vet Phone
            </span>
            <input
              type="tel"
              value={emergencyVetPhone}
              onChange={(e) => setEmergencyVetPhone(e.target.value)}
              placeholder="+91 80 4123 8900"
              className="w-full min-h-[42px] px-3 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-[#FC8019]"
            />
          </label>

          <label className="block space-y-1">
            <span className="text-xs font-bold text-slate-700 dark:text-slate-200">
              Visit Count
            </span>
            <input
              type="number"
              min={0}
              max={10000}
              value={visitCount}
              onChange={(e) => setVisitCount(e.target.value)}
              className="w-full min-h-[42px] px-3 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm font-mono tabular-nums text-slate-900 dark:text-white focus:outline-none focus:border-[#FC8019]"
            />
          </label>

          <label className="block space-y-1">
            <span className="text-xs font-bold text-slate-700 dark:text-slate-200">
              Household Preferences
            </span>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="WhatsApp photo updates, weekend pickup..."
              className="w-full min-h-[42px] px-3 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-[#FC8019]"
            />
          </label>
        </div>

        {/* Optional First Pet Card (Create Mode Only) */}
        {!editingCustomer && (
          <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 p-4 space-y-3 bg-slate-50/60 dark:bg-slate-900/40">
            <label className="flex items-center justify-between gap-3 cursor-pointer">
              <div>
                <p className="text-xs font-extrabold text-slate-900 dark:text-white">
                  Create First Pet Collector Card Now
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  You can add more dogs or cats under this Customer ID anytime.
                </p>
              </div>
              <input
                type="checkbox"
                checked={includeFirstPet}
                onChange={(e) => setIncludeFirstPet(e.target.checked)}
                className="w-4 h-4 accent-[#FC8019]"
              />
            </label>

            {includeFirstPet && (
              <div className="space-y-3 pt-2 border-t border-slate-200/70 dark:border-slate-800">
                <div className="grid grid-cols-2 gap-2">
                  {(['Dog', 'Cat'] as PetType[]).map((type) => (
                    <button
                      key={type}
                      type="button"
                      onClick={() => setPetType(type)}
                      className={`min-h-[40px] rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 border spring-press ${
                        petType === type
                          ? 'bg-[#FC8019]/12 border-[#FC8019] text-[#FC8019]'
                          : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {type === 'Dog' ? <Dog className="w-4 h-4" /> : <Cat className="w-4 h-4" />}
                      {type}
                    </button>
                  ))}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <input
                    type="text"
                    required={includeFirstPet}
                    value={petName}
                    onChange={(e) => setPetName(e.target.value)}
                    placeholder="Pet Name * (e.g. Bruno)"
                    className="min-h-[40px] px-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-[#FC8019]"
                  />
                  <input
                    type="text"
                    value={petBreed}
                    onChange={(e) => setPetBreed(e.target.value)}
                    placeholder="Breed (e.g. Golden Retriever)"
                    className="min-h-[40px] px-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-[#FC8019]"
                  />
                  <input
                    type="text"
                    value={petAge}
                    onChange={(e) => setPetAge(e.target.value)}
                    placeholder="Age (e.g. 3 yrs)"
                    className="min-h-[40px] px-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-[#FC8019]"
                  />
                  <input
                    type="text"
                    value={petWeight}
                    onChange={(e) => setPetWeight(e.target.value)}
                    placeholder="Weight (e.g. 28 kg)"
                    className="min-h-[40px] px-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-[#FC8019]"
                  />
                </div>

                <textarea
                  rows={2}
                  value={petBehaviour}
                  onChange={(e) => setPetBehaviour(e.target.value)}
                  placeholder="Behaviour & temperament (e.g. Social with dogs, gentle with nail trims)"
                  className="w-full p-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-[#FC8019]"
                />

                <textarea
                  rows={2}
                  value={petMedical}
                  onChange={(e) => setPetMedical(e.target.value)}
                  placeholder="Medical condition, allergies, or medications (or 'None')"
                  className="w-full p-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-[#FC8019]"
                />

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <input
                    type="text"
                    value={petVaxName}
                    onChange={(e) => setPetVaxName(e.target.value)}
                    placeholder="Vaccine (e.g. Rabies + DHPPi)"
                    className="min-h-[40px] px-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-[#FC8019]"
                  />
                  <input
                    type="date"
                    value={petVaxDue}
                    onChange={(e) => setPetVaxDue(e.target.value)}
                    aria-label="Vaccination due date"
                    className="min-h-[40px] px-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-[#FC8019]"
                  />
                </div>

                <div className="flex items-center gap-2">
                  <label className="min-h-[38px] px-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 cursor-pointer hover:border-[#FC8019]">
                    <Upload className="w-3.5 h-3.5" />
                    Upload Photo
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handlePhotoUpload}
                      className="hidden"
                    />
                  </label>
                  <label className="min-h-[38px] px-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 cursor-pointer hover:border-[#FC8019]">
                    <Camera className="w-3.5 h-3.5" />
                    Camera
                    <input
                      type="file"
                      accept="image/*"
                      capture="environment"
                      onChange={handlePhotoUpload}
                      className="hidden"
                    />
                  </label>
                  {petPhoto && (
                    <div className="relative ml-auto">
                      <img
                        src={petPhoto}
                        alt="Preview"
                        className="w-10 h-10 rounded-lg object-cover border border-slate-300 dark:border-slate-700"
                      />
                      <button
                        type="button"
                        onClick={() => setPetPhoto('')}
                        aria-label="Remove photo"
                        className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-slate-900 text-white flex items-center justify-center"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Footer Actions */}
        <div className="flex items-center justify-between gap-3 pt-2 border-t border-slate-100 dark:border-slate-800">
          {editingCustomer ? (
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
              {confirmDelete
                ? `Confirm Delete (${linkedPetCount} pet${linkedPetCount === 1 ? '' : 's'})`
                : 'Delete Customer'}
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
              {editingCustomer ? 'Save Changes' : 'Register Customer'}
            </button>
          </div>
        </div>
      </form>
    </BottomSheet>
  );
}
