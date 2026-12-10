import React, { useEffect, useRef, useState } from 'react';
import { Camera, Trash2, Upload, User } from 'lucide-react';
import { useApp, type EmployeePayload } from '../../context/AppContext';
import type { EmployeeCard, EmployeeStatus, HierarchyLabel } from '../../types';
import { compressImageFile } from '../../utils/imageUtils';
import BottomSheet from '../ui/BottomSheet';

export const HIERARCHY_TIERS: Array<{ tier: number; label: HierarchyLabel }> = [
  { tier: 1, label: 'Director' },
  { tier: 2, label: 'Store Manager' },
  { tier: 3, label: 'Shift Lead' },
  { tier: 4, label: 'Cat Care Specialist' },
  { tier: 5, label: 'Retail Associate' },
];

export const EMPLOYEE_STATUSES: EmployeeStatus[] = [
  'On Duty',
  'On Break',
  'Off Shift',
  'On Leave',
];

interface EmployeeEditorSheetProps {
  open: boolean;
  onClose: () => void;
  employee: EmployeeCard | null;
  existingEmployees: EmployeeCard[];
}

export default function EmployeeEditorSheet({
  open,
  onClose,
  employee,
  existingEmployees,
}: EmployeeEditorSheetProps) {
  const { isAdmin, addEmployee, updateEmployee, deleteEmployee, addToast } = useApp();

  const [name, setName] = useState('');
  const [roleTitle, setRoleTitle] = useState('');
  const [hierarchyTier, setHierarchyTier] = useState<number>(4);
  const [reportsTo, setReportsTo] = useState('');
  const [status, setStatus] = useState<EmployeeStatus>('On Duty');
  const [statusNote, setStatusNote] = useState('');
  const [photoUrl, setPhotoUrl] = useState('');
  const [imgError, setImgError] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    setConfirmDelete(false);
    setImgError(false);
    if (employee) {
      setName(employee.name);
      setRoleTitle(employee.roleTitle);
      setHierarchyTier(employee.hierarchyTier);
      setReportsTo(employee.reportsTo);
      setStatus(employee.status);
      setStatusNote(employee.statusNote);
      setPhotoUrl(employee.photoUrl);
    } else {
      setName('');
      setRoleTitle('');
      setHierarchyTier(4);
      const defaultManager = existingEmployees.find((e) => e.hierarchyTier <= 2)?.name || '';
      setReportsTo(defaultManager);
      setStatus('On Duty');
      setStatusNote('');
      setPhotoUrl('');
    }
  }, [open, employee, existingEmployees]);

  const selectedTierObj =
    HIERARCHY_TIERS.find((t) => t.tier === hierarchyTier) || HIERARCHY_TIERS[3];

  const handlePhotoSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const dataUrl = await compressImageFile(file, 360, 0.72);
      setImgError(false);
      setPhotoUrl(dataUrl);
    } catch (err) {
      addToast(err instanceof Error ? err.message : 'Could not process photo', 'error');
    }
  };

  const lockedFields = Boolean(employee && !isAdmin);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if ((!lockedFields && (!name.trim() || !roleTitle.trim())) || submitting) return;
    setSubmitting(true);

    const ok = employee
      ? await updateEmployee(
          employee.id,
          lockedFields
            ? {
                status,
                statusNote: statusNote.trim(),
                photoUrl,
              }
            : {
                name: name.trim(),
                roleTitle: roleTitle.trim(),
                hierarchyTier: selectedTierObj.tier,
                hierarchyLabel: selectedTierObj.label,
                reportsTo: reportsTo.trim(),
                status,
                statusNote: statusNote.trim(),
                photoUrl,
              }
        )
      : await addEmployee({
          name: name.trim(),
          roleTitle: roleTitle.trim(),
          hierarchyTier: selectedTierObj.tier,
          hierarchyLabel: selectedTierObj.label,
          reportsTo: reportsTo.trim(),
          status,
          statusNote: statusNote.trim(),
          photoUrl,
        } satisfies EmployeePayload);

    setSubmitting(false);
    if (ok) onClose();
  };

  const handleDelete = async () => {
    if (!employee) return;
    await deleteEmployee(employee.id);
    onClose();
  };

  const potentialManagers = existingEmployees.filter(
    (e) => e.id !== employee?.id && e.hierarchyTier <= hierarchyTier
  );

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title={employee ? `Edit ${employee.name}` : 'New Employee Card'}
      subtitle="Set photo, team hierarchy tier, reporting line, and live status sign"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {/* Photo Upload & Live Camera Row */}
        <div className="flex items-center gap-4 p-3 rounded-2xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200/70 dark:border-slate-800">
          <div className="w-18 h-18 rounded-2xl overflow-hidden bg-slate-200 dark:bg-slate-800 flex items-center justify-center shrink-0 border border-slate-200 dark:border-slate-700">
            {photoUrl && !imgError ? (
              <img
                src={photoUrl}
                alt={name || 'Employee preview'}
                onError={() => setImgError(true)}
                className="w-full h-full object-cover"
              />
            ) : (
              <User className="w-7 h-7 text-slate-400" />
            )}
          </div>
          <div className="flex-1 min-w-0 space-y-2">
            <p className="text-xs font-bold text-slate-800 dark:text-slate-100">Staff Portrait</p>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 hover:border-[#FC8019] spring-press"
              >
                <Upload className="w-3.5 h-3.5 text-[#FC8019]" />
                {photoUrl ? 'Change Photo' : 'Add Photo'}
              </button>
              <button
                type="button"
                onClick={() => cameraInputRef.current?.click()}
                className="min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 hover:border-[#FC8019] spring-press"
              >
                <Camera className="w-3.5 h-3.5 text-[#FC8019]" />
                Camera
              </button>
            </div>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              onChange={handlePhotoSelect}
              className="hidden"
            />
            <input
              ref={cameraInputRef}
              type="file"
              accept="image/*"
              capture="user"
              onChange={handlePhotoSelect}
              className="hidden"
            />
          </div>
        </div>

        {lockedFields && (
          <p className="text-[11px] font-medium text-amber-700 dark:text-amber-300 bg-amber-500/10 border border-amber-500/25 rounded-xl px-3 py-2">
            Unlock Manager PIN in top bar to edit name, role, hierarchy tier, or reporting line.
          </p>
        )}

        {/* Name & Role */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              Full Name
            </label>
            <input
              type="text"
              required
              disabled={lockedFields}
              maxLength={80}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g., Rohan Kapoor"
              className="mt-1 w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm focus:outline-none focus:ring-2 focus:ring-[#FC8019] disabled:opacity-60 disabled:cursor-not-allowed"
            />
          </div>
          <div>
            <label className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              Role Title
            </label>
            <input
              type="text"
              required
              disabled={lockedFields}
              maxLength={80}
              value={roleTitle}
              onChange={(e) => setRoleTitle(e.target.value)}
              placeholder="e.g., Cat Boarding Lead"
              className="mt-1 w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm focus:outline-none focus:ring-2 focus:ring-[#FC8019] disabled:opacity-60 disabled:cursor-not-allowed"
            />
          </div>
        </div>

        {/* Hierarchy Tier & Reports To */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              Hierarchy Tier
            </label>
            <select
              disabled={lockedFields}
              value={hierarchyTier}
              onChange={(e) => setHierarchyTier(Number(e.target.value))}
              className="mt-1 w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm focus:outline-none focus:ring-2 focus:ring-[#FC8019] disabled:opacity-60 disabled:cursor-not-allowed"
            >
              {HIERARCHY_TIERS.map((item) => (
                <option key={item.tier} value={item.tier}>
                  Tier {item.tier} · {item.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              Reports To
            </label>
            <input
              type="text"
              disabled={lockedFields}
              list="pawops-managers-list"
              maxLength={80}
              value={reportsTo}
              onChange={(e) => setReportsTo(e.target.value)}
              placeholder={hierarchyTier === 1 ? 'Owner / Board' : 'Select or type supervisor'}
              className="mt-1 w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm focus:outline-none focus:ring-2 focus:ring-[#FC8019] disabled:opacity-60 disabled:cursor-not-allowed"
            />
            <datalist id="pawops-managers-list">
              {potentialManagers.map((m) => (
                <option key={m.id} value={m.name} />
              ))}
            </datalist>
          </div>
        </div>

        {/* Status Sign Selector */}
        <div>
          <label className="text-xs font-semibold text-slate-500 dark:text-slate-400">
            Live Status Sign
          </label>
          <div className="mt-1.5 grid grid-cols-2 sm:grid-cols-4 gap-2">
            {EMPLOYEE_STATUSES.map((opt) => {
              const active = status === opt;
              return (
                <button
                  key={opt}
                  type="button"
                  onClick={() => setStatus(opt)}
                  className={`min-h-[40px] px-3 py-2 rounded-xl text-xs font-bold border transition-colors spring-press ${
                    active
                      ? 'bg-[#FC8019]/12 border-[#FC8019] text-[#FC8019]'
                      : 'bg-slate-50 dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {opt}
                </button>
              );
            })}
          </div>
        </div>

        {/* Status Note */}
        <div>
          <label className="text-xs font-semibold text-slate-500 dark:text-slate-400">
            Status Note
          </label>
          <input
            type="text"
            maxLength={160}
            value={statusNote}
            onChange={(e) => setStatusNote(e.target.value)}
            placeholder="e.g., Supervising morning feeding & litter audit"
            className="mt-1 w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm focus:outline-none focus:ring-2 focus:ring-[#FC8019]"
          />
        </div>

        {/* Footer Actions */}
        <div className="flex items-center gap-2 pt-2">
          <button
            type="submit"
            disabled={submitting}
            className="flex-1 min-h-[44px] py-2.5 rounded-xl bg-[#FC8019] hover:bg-[#E56E0C] text-white text-sm font-bold spring-press disabled:opacity-60"
          >
            {submitting
              ? 'Saving Card...'
              : employee
                ? 'Save Employee Card'
                : 'Add Employee Card'}
          </button>

          {employee && isAdmin && (
            confirmDelete ? (
              <button
                type="button"
                onClick={handleDelete}
                className="min-h-[44px] px-4 py-2.5 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold whitespace-nowrap spring-press"
              >
                Confirm Delete
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmDelete(true)}
                aria-label="Remove employee card"
                className="min-w-[44px] min-h-[44px] rounded-xl bg-red-500/10 text-red-600 dark:text-red-400 hover:bg-red-500/20 flex items-center justify-center spring-press"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            )
          )}
        </div>
      </form>
    </BottomSheet>
  );
}
