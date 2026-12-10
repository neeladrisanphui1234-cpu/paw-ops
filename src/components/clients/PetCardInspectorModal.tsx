import { useState } from 'react';
import {
  Award,
  Cat,
  Dog,
  Download,
  Loader2,
  Mail,
  MessageCircle,
  Pencil,
  Phone,
  Plus,
  ShieldAlert,
  Stethoscope,
  Syringe,
  User,
} from 'lucide-react';
import type { CustomerProfile, PetProfile } from '../../types';
import {
  buildPetWhatsAppUrl,
  downloadPetCardPng,
  getLoyaltyTier,
  getVaccinationStatus,
  hasMedicalAlert,
} from '../../utils/petCardUtils';
import { formatRelativeTime } from '../../utils/timeUtils';
import BottomSheet from '../ui/BottomSheet';

interface PetCardInspectorModalProps {
  open: boolean;
  onClose: () => void;
  pet: PetProfile | null;
  customer: CustomerProfile | null;
  siblingPets: PetProfile[];
  isAdmin: boolean;
  onSelectPet: (pet: PetProfile) => void;
  onLogVisit: (customerId: string) => Promise<boolean>;
  onEditPet: (pet: PetProfile) => void;
  onEditCustomer: (customer: CustomerProfile) => void;
  onCardExported?: (petName: string) => void;
  onCardExportError?: (msg: string) => void;
}

export default function PetCardInspectorModal({
  open,
  onClose,
  pet,
  customer,
  siblingPets,
  isAdmin,
  onSelectPet,
  onLogVisit,
  onEditPet,
  onEditCustomer,
  onCardExported,
  onCardExportError,
}: PetCardInspectorModalProps) {
  const [loggingVisit, setLoggingVisit] = useState(false);
  const [exportingPng, setExportingPng] = useState(false);
  const [imgError, setImgError] = useState(false);

  if (!pet || !customer) return null;

  const isDog = pet.petType === 'Dog';
  const loyalty = getLoyaltyTier(customer.visitCount);
  const vax = getVaccinationStatus(pet.vaccinationDueDate);
  const medAlert = hasMedicalAlert(pet.medicalCondition);
  const whatsappUrl = buildPetWhatsAppUrl(pet, customer);

  const handleLogVisit = async () => {
    if (loggingVisit) return;
    setLoggingVisit(true);
    try {
      await onLogVisit(customer.id);
    } finally {
      setLoggingVisit(false);
    }
  };

  const handleDownload = async () => {
    if (exportingPng) return;
    setExportingPng(true);
    try {
      await downloadPetCardPng(pet, customer);
      onCardExported?.(pet.name);
    } catch {
      onCardExportError?.('Could not generate card PNG.');
    } finally {
      setExportingPng(false);
    }
  };

  const vaxColor =
    vax.status === 'Overdue'
      ? 'text-red-600 dark:text-rose-400'
      : vax.status === 'Due Soon'
      ? 'text-amber-700 dark:text-amber-300'
      : vax.status === 'Up to Date'
      ? 'text-emerald-700 dark:text-emerald-400'
      : 'text-slate-500 dark:text-slate-400';

  const progressPct = loyalty.nextMilestone
    ? Math.min(100, Math.round((customer.visitCount / loyalty.nextMilestone) * 100))
    : 100;

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title={`${pet.name} · ${customer.id}`}
      subtitle={`${pet.petType} · ${pet.breed} · Owner: ${customer.name}`}
      maxWidth="max-w-3xl"
    >
      <div className="grid grid-cols-1 md:grid-cols-12 gap-5">
        {/* Left: Collector Card Preview */}
        <div className="md:col-span-5 space-y-3">
          <div
            className={`holo-card rounded-[22px] p-[2px] ${
              isDog
                ? 'bg-gradient-to-br from-amber-300 via-amber-500/70 to-orange-900'
                : 'bg-gradient-to-br from-teal-200 via-teal-400/70 to-slate-700'
            } shadow-xl`}
          >
            <div
              className={`relative rounded-[20px] overflow-hidden p-4 text-white space-y-3 ${
                isDog
                  ? 'bg-gradient-to-br from-[#1C140D] via-[#281C11] to-[#120D08]'
                  : 'bg-gradient-to-br from-[#0B141B] via-[#132530] to-[#080F15]'
              }`}
            >
              <div
                aria-hidden="true"
                className={isDog ? 'holo-sheen-dog' : 'holo-sheen-cat'}
              />
              <div className="relative z-10 flex items-center justify-between gap-2">
                <span className="font-mono text-xs font-extrabold tracking-wide tabular-nums">
                  {customer.id}
                </span>
                <span
                  className={`font-mono text-xs font-extrabold tabular-nums ${
                    isDog ? 'text-amber-300' : 'text-teal-300'
                  }`}
                >
                  VISIT #{customer.visitCount}
                </span>
              </div>

              <div className="relative z-10 aspect-[4/3] rounded-xl overflow-hidden border border-white/20 bg-black/30">
                {pet.photoUrl && !imgError ? (
                  <img
                    src={pet.photoUrl}
                    alt={pet.name}
                    onError={() => setImgError(true)}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center text-slate-300">
                    {isDog ? <Dog className="w-12 h-12" /> : <Cat className="w-12 h-12" />}
                  </div>
                )}
              </div>

              <div className="relative z-10">
                <p
                  className={`font-mono text-[10px] font-bold uppercase tracking-[0.14em] ${
                    isDog ? 'text-amber-300' : 'text-teal-300'
                  }`}
                >
                  {pet.petType} · {loyalty.label}
                </p>
                <h4 className="text-xl font-extrabold tracking-tight leading-tight mt-0.5">
                  {pet.name}
                </h4>
                <p className="text-xs text-slate-300 mt-0.5">
                  {pet.breed}
                  {pet.ageLabel ? ` · ${pet.ageLabel}` : ''}
                  {pet.weightKg ? ` · ${pet.weightKg}` : ''}
                </p>
              </div>
            </div>
          </div>

          {/* Primary Quick Actions */}
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={handleLogVisit}
              disabled={loggingVisit}
              className="col-span-2 min-h-[44px] rounded-xl bg-[#FC8019] hover:bg-[#E56E0C] disabled:opacity-60 text-white text-xs font-extrabold inline-flex items-center justify-center gap-2 spring-press shadow-sm"
            >
              {loggingVisit ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Plus className="w-4 h-4" />
              )}
              Log +1 Visit (Visit #{customer.visitCount + 1})
            </button>

            <button
              type="button"
              onClick={handleDownload}
              disabled={exportingPng}
              className="min-h-[42px] px-3 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-bold inline-flex items-center justify-center gap-1.5 spring-press"
            >
              {exportingPng ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Download className="w-4 h-4" />
              )}
              Save 2× PNG
            </button>

            <a
              href={whatsappUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="min-h-[42px] px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 spring-press"
            >
              <MessageCircle className="w-4 h-4" />
              WhatsApp
            </a>
          </div>
        </div>

        {/* Right: Full Dossier, Medical, Vaccination & Owner Contact */}
        <div className="md:col-span-7 space-y-4">
          {/* Loyalty Progress */}
          <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 p-3.5 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-slate-900 dark:text-white inline-flex items-center gap-1.5">
                <Award className="w-4 h-4 text-[#FC8019]" />
                {loyalty.label}
              </span>
              <span className="font-mono text-xs font-bold text-slate-600 dark:text-slate-300 tabular-nums">
                {customer.visitCount} visits
                {customer.lastVisitAt ? ` · Last ${formatRelativeTime(customer.lastVisitAt)}` : ''}
              </span>
            </div>
            <div className="h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
              <div
                className="h-full rounded-full bg-[#FC8019] transition-all duration-300"
                style={{ width: `${progressPct}%` }}
              />
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              {loyalty.nextMilestone
                ? `${loyalty.visitsToNext} more visit${loyalty.visitsToNext === 1 ? '' : 's'} to reach next loyalty tier.`
                : 'Highest tier unlocked — Platinum Legend member.'}
            </p>
          </div>

          {/* Behaviour & Medical Details */}
          <div className="space-y-2.5">
            <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 p-3.5">
              <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Behaviour &amp; Handling Notes
              </p>
              <p className="text-sm text-slate-800 dark:text-slate-100 mt-1 leading-relaxed">
                {pet.behaviour || 'No behaviour notes recorded.'}
              </p>
            </div>

            <div
              className={`rounded-xl border p-3.5 ${
                medAlert
                  ? 'bg-rose-50/80 dark:bg-rose-950/30 border-rose-300 dark:border-rose-800'
                  : 'border-slate-200/80 dark:border-slate-800'
              }`}
            >
              <p
                className={`font-mono text-[10px] font-bold uppercase tracking-wider inline-flex items-center gap-1.5 ${
                  medAlert
                    ? 'text-rose-700 dark:text-rose-300'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                {medAlert && <ShieldAlert className="w-3.5 h-3.5" />}
                Medical Condition &amp; Allergies
              </p>
              <p className="text-sm text-slate-900 dark:text-slate-100 mt-1 leading-relaxed">
                {pet.medicalCondition || 'None recorded — standard care protocol.'}
              </p>
            </div>
          </div>

          {/* Vaccination & Emergency Vet */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 p-3.5">
              <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 inline-flex items-center gap-1.5">
                <Syringe className="w-3.5 h-3.5" />
                Vaccination Expiry
              </p>
              <p className="text-sm font-bold text-slate-900 dark:text-white mt-1">
                {pet.vaccinationName || 'Core Vaccine'}
              </p>
              <p className={`text-xs font-bold mt-0.5 tabular-nums ${vaxColor}`}>
                {vax.status} · {vax.summary}
              </p>
            </div>

            <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 p-3.5">
              <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 inline-flex items-center gap-1.5">
                <Stethoscope className="w-3.5 h-3.5" />
                Emergency Vet
              </p>
              <p className="text-sm font-bold text-slate-900 dark:text-white mt-1">
                {customer.emergencyVetName || 'Not on file'}
              </p>
              {customer.emergencyVetPhone ? (
                <a
                  href={`tel:${customer.emergencyVetPhone}`}
                  className="inline-flex items-center gap-1 text-xs font-mono font-bold text-[#FC8019] hover:underline mt-0.5"
                >
                  <Phone className="w-3 h-3" />
                  {customer.emergencyVetPhone}
                </a>
              ) : (
                <p className="text-xs text-slate-500 mt-0.5">No vet phone recorded</p>
              )}
            </div>
          </div>

          {/* Owner Contact & Notes */}
          <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 p-3.5 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 inline-flex items-center gap-1.5">
                <User className="w-3.5 h-3.5" />
                Customer Contact ({customer.id})
              </p>
              {isAdmin && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onEditCustomer(customer);
                  }}
                  className="text-xs font-bold text-[#FC8019] hover:underline inline-flex items-center gap-1"
                >
                  <Pencil className="w-3 h-3" />
                  Edit Owner
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
              <span className="font-bold text-slate-900 dark:text-white">{customer.name}</span>
              {customer.phone && (
                <a
                  href={`tel:${customer.phone}`}
                  className="font-mono text-slate-600 dark:text-slate-300 hover:text-[#FC8019] inline-flex items-center gap-1"
                >
                  <Phone className="w-3 h-3" />
                  {customer.phone}
                </a>
              )}
              {customer.email && (
                <a
                  href={`mailto:${customer.email}`}
                  className="text-slate-600 dark:text-slate-300 hover:text-[#FC8019] inline-flex items-center gap-1"
                >
                  <Mail className="w-3 h-3" />
                  {customer.email}
                </a>
              )}
            </div>
            {customer.notes && (
              <p className="text-xs text-slate-600 dark:text-slate-300 pt-1 border-t border-slate-100 dark:border-slate-800">
                {customer.notes}
              </p>
            )}
          </div>

          {/* Sibling Pets under same Customer ID */}
          {siblingPets.length > 1 && (
            <div className="space-y-1.5">
              <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Other Pets Under {customer.id}
              </p>
              <div className="flex flex-wrap gap-2">
                {siblingPets.map((sib) => {
                  const active = sib.id === pet.id;
                  return (
                    <button
                      key={sib.id}
                      type="button"
                      onClick={() => {
                        setImgError(false);
                        onSelectPet(sib);
                      }}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 border spring-press ${
                        active
                          ? 'bg-[#FC8019]/12 border-[#FC8019] text-[#FC8019]'
                          : 'bg-slate-50 dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-slate-400'
                      }`}
                    >
                      {sib.petType === 'Dog' ? (
                        <Dog className="w-3.5 h-3.5" />
                      ) : (
                        <Cat className="w-3.5 h-3.5" />
                      )}
                      {sib.name}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {isAdmin && (
            <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex justify-end">
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onEditPet(pet);
                }}
                className="min-h-[40px] px-4 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 text-xs font-bold inline-flex items-center gap-1.5 spring-press"
              >
                <Pencil className="w-3.5 h-3.5" />
                Edit Pet Card
              </button>
            </div>
          )}
        </div>
      </div>
    </BottomSheet>
  );
}
