import React, { useState } from 'react';
import {
  Cat,
  Dog,
  Download,
  Eye,
  HeartPulse,
  Loader2,
  MessageCircle,
  Pencil,
  Plus,
  ShieldAlert,
  Stethoscope,
  Syringe,
} from 'lucide-react';
import type { CustomerProfile, PetProfile } from '../../types';
import {
  buildPetWhatsAppUrl,
  downloadPetCardPng,
  getLoyaltyTier,
  getVaccinationStatus,
  hasMedicalAlert,
} from '../../utils/petCardUtils';

interface PetCollectorCardProps {
  pet: PetProfile;
  customer: CustomerProfile;
  isAdmin: boolean;
  onLogVisit: (customerId: string) => Promise<boolean>;
  onInspect: (pet: PetProfile, customer: CustomerProfile) => void;
  onEditPet: (pet: PetProfile) => void;
  onCardExported?: (petName: string) => void;
  onCardExportError?: (msg: string) => void;
  compact?: boolean;
}

export default function PetCollectorCard({
  pet,
  customer,
  isAdmin,
  onLogVisit,
  onInspect,
  onEditPet,
  onCardExported,
  onCardExportError,
  compact = false,
}: PetCollectorCardProps) {
  const [imgError, setImgError] = useState(false);
  const [loggingVisit, setLoggingVisit] = useState(false);
  const [exportingPng, setExportingPng] = useState(false);

  const isDog = pet.petType === 'Dog';
  const loyalty = getLoyaltyTier(customer.visitCount);
  const vax = getVaccinationStatus(pet.vaccinationDueDate);
  const medAlert = hasMedicalAlert(pet.medicalCondition);
  const whatsappUrl = buildPetWhatsAppUrl(pet, customer);

  const handlePointerMove = (e: React.MouseEvent<HTMLElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / Math.max(rect.width, 1)) * 100;
    const y = ((e.clientY - rect.top) / Math.max(rect.height, 1)) * 100;
    e.currentTarget.style.setProperty('--mx', `${x.toFixed(1)}%`);
    e.currentTarget.style.setProperty('--my', `${y.toFixed(1)}%`);
  };

  const handlePointerLeave = (e: React.MouseEvent<HTMLElement>) => {
    e.currentTarget.style.setProperty('--mx', '50%');
    e.currentTarget.style.setProperty('--my', '28%');
  };

  const handleVisitClick = async () => {
    if (loggingVisit) return;
    setLoggingVisit(true);
    try {
      await onLogVisit(customer.id);
    } finally {
      setLoggingVisit(false);
    }
  };

  const handleDownloadPng = async () => {
    if (exportingPng) return;
    setExportingPng(true);
    try {
      await downloadPetCardPng(pet, customer);
      onCardExported?.(pet.name);
    } catch {
      onCardExportError?.('Could not export card PNG.');
    } finally {
      setExportingPng(false);
    }
  };

  const frameGradient = isDog
    ? 'bg-gradient-to-br from-amber-300/80 via-amber-500/55 to-orange-900/70'
    : 'bg-gradient-to-br from-teal-200/75 via-teal-400/50 to-slate-600/75';

  const cardSurface = isDog
    ? 'bg-gradient-to-br from-[#1C140D] via-[#261B11] to-[#120D08]'
    : 'bg-gradient-to-br from-[#0B141B] via-[#13232E] to-[#080F15]';

  const accentText = isDog ? 'text-amber-300' : 'text-teal-300';
  const panelStyle = isDog
    ? 'bg-amber-50/[0.05] border-amber-300/20'
    : 'bg-teal-50/[0.05] border-teal-200/20';

  const vaxColorClass =
    vax.status === 'Overdue'
      ? 'text-rose-300'
      : vax.status === 'Due Soon'
      ? 'text-amber-300'
      : vax.status === 'Up to Date'
      ? 'text-emerald-300'
      : 'text-slate-300';

  const showPhoto = Boolean(pet.photoUrl && !imgError);
  const initials = (pet.name || 'P').slice(0, 2).toUpperCase();

  return (
    <article
      onMouseMove={handlePointerMove}
      onMouseLeave={handlePointerLeave}
      className={`holo-card rounded-[22px] p-[2px] ${frameGradient} shadow-lg transition-transform duration-200 hover:-translate-y-0.5 flex flex-col`}
    >
      <div
        className={`relative rounded-[20px] ${cardSurface} text-slate-100 overflow-hidden flex-1 flex flex-col`}
      >
        {/* Holographic Foil Specular Sheen */}
        <div
          aria-hidden="true"
          className={isDog ? 'holo-sheen-dog' : 'holo-sheen-cat'}
        />

        {/* Subtle Inner Hairline Border */}
        <div
          aria-hidden="true"
          className={`pointer-events-none absolute inset-[6px] rounded-[15px] border ${
            isDog ? 'border-amber-200/20' : 'border-teal-200/20'
          }`}
        />

        <div className={`relative z-10 flex flex-col flex-1 ${compact ? 'p-3.5 gap-2.5' : 'p-4 gap-3'}`}>
          {/* Top Serial Header: Customer ID + Visit Number + Loyalty Tier */}
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className={`font-mono text-[10px] font-bold tracking-[0.14em] uppercase ${accentText}`}>
                  {pet.petType} Edition
                </span>
                <span className="text-slate-500 text-[10px]">·</span>
                <span className="font-mono text-xs font-extrabold text-white tabular-nums">
                  {customer.id}
                </span>
              </div>
              <p className="text-xs font-semibold text-slate-300 truncate mt-0.5">
                Owner: {customer.name}
              </p>
            </div>

            <div className="text-right shrink-0">
              <p className="font-mono text-sm font-extrabold text-white tabular-nums leading-tight">
                Visit #{customer.visitCount}
              </p>
              <p className={`text-[10px] font-bold uppercase tracking-wider mt-0.5 ${loyalty.badgeTextColor}`}>
                {loyalty.label}
              </p>
            </div>
          </div>

          {/* Framed Studio Portrait */}
          <button
            type="button"
            onClick={() => onInspect(pet, customer)}
            className={`group relative w-full ${
              compact ? 'aspect-[16/10]' : 'aspect-[4/3]'
            } rounded-xl overflow-hidden border ${
              isDog ? 'border-amber-300/35 bg-[#1A130D]' : 'border-teal-200/35 bg-[#0E1A22]'
            } text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FC8019]`}
            aria-label={`Inspect collector card for ${pet.name}`}
          >
            {showPhoto ? (
              <img
                src={pet.photoUrl}
                alt={`${pet.name}, ${pet.breed} ${pet.petType}`}
                onError={() => setImgError(true)}
                className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
              />
            ) : (
              <div className="w-full h-full flex flex-col items-center justify-center gap-2 bg-gradient-to-br from-white/5 to-transparent">
                <div
                  className={`w-14 h-14 rounded-2xl flex items-center justify-center border ${
                    isDog
                      ? 'bg-amber-400/15 border-amber-300/30 text-amber-200'
                      : 'bg-teal-400/15 border-teal-300/30 text-teal-200'
                  }`}
                >
                  {isDog ? <Dog className="w-7 h-7" /> : <Cat className="w-7 h-7" />}
                </div>
                <span className="font-mono text-xs font-bold tracking-widest text-slate-300">
                  {initials}
                </span>
              </div>
            )}

            {/* Bottom Portrait Scrim */}
            <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/90 via-black/55 to-transparent px-3 pt-8 pb-2.5 flex items-end justify-between gap-2">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  {isDog ? (
                    <Dog className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                  ) : (
                    <Cat className="w-3.5 h-3.5 text-teal-300 shrink-0" />
                  )}
                  <h3 className="text-lg font-extrabold tracking-tight text-white truncate leading-tight">
                    {pet.name}
                  </h3>
                </div>
                <p className="text-xs font-medium text-slate-200/90 truncate mt-0.5">
                  {pet.breed}
                </p>
              </div>
              {(pet.ageLabel || pet.weightKg) && (
                <div className="text-right shrink-0 font-mono text-[11px] font-semibold text-slate-200 tabular-nums">
                  {[pet.ageLabel, pet.weightKg].filter(Boolean).join(' · ')}
                </div>
              )}
            </div>
          </button>

          {/* Spec Blocks: Behaviour & Medical */}
          <div className="space-y-2 flex-1">
            <div className={`rounded-xl border px-3 py-2 ${panelStyle}`}>
              <p className={`font-mono text-[10px] font-bold uppercase tracking-[0.12em] ${accentText}`}>
                Behaviour &amp; Handling
              </p>
              <p className="text-xs text-slate-100/95 leading-snug mt-0.5 line-clamp-2">
                {pet.behaviour || 'Calm & friendly. No special handling notes.'}
              </p>
            </div>

            <div
              className={`rounded-xl border px-3 py-2 ${
                medAlert
                  ? 'bg-rose-500/12 border-rose-400/45'
                  : panelStyle
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span
                  className={`font-mono text-[10px] font-bold uppercase tracking-[0.12em] inline-flex items-center gap-1 ${
                    medAlert ? 'text-rose-300' : accentText
                  }`}
                >
                  {medAlert ? (
                    <ShieldAlert className="w-3 h-3 shrink-0" />
                  ) : (
                    <HeartPulse className="w-3 h-3 shrink-0" />
                  )}
                  Medical Condition
                </span>
                {medAlert && (
                  <span className="font-mono text-[10px] font-extrabold uppercase tracking-wider text-rose-200">
                    Alert
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-100/95 leading-snug mt-0.5 line-clamp-2">
                {pet.medicalCondition || 'None recorded — standard care protocol.'}
              </p>
            </div>

            {/* Vaccination & Emergency Vet Strip */}
            <div className={`rounded-xl border px-3 py-2 grid grid-cols-2 gap-2.5 ${panelStyle}`}>
              <div className="min-w-0">
                <p className="font-mono text-[10px] font-bold uppercase tracking-[0.1em] text-slate-400 inline-flex items-center gap-1">
                  <Syringe className="w-3 h-3 shrink-0" />
                  Vaccine
                </p>
                <p className="text-[11px] font-semibold text-white truncate mt-0.5">
                  {pet.vaccinationName || 'Core Vaccine'}
                </p>
                <p className={`font-mono text-[10px] font-bold tabular-nums mt-0.5 ${vaxColorClass}`}>
                  {vax.status} · {vax.formattedDate}
                </p>
              </div>
              <div className="min-w-0 border-l border-white/10 pl-2.5">
                <p className="font-mono text-[10px] font-bold uppercase tracking-[0.1em] text-slate-400 inline-flex items-center gap-1">
                  <Stethoscope className="w-3 h-3 shrink-0" />
                  Emergency Vet
                </p>
                <p className="text-[11px] font-semibold text-white truncate mt-0.5">
                  {customer.emergencyVetName || 'Not on file'}
                </p>
                <p className="font-mono text-[10px] text-slate-300 truncate tabular-nums mt-0.5">
                  {customer.emergencyVetPhone || '—'}
                </p>
              </div>
            </div>
          </div>

          {/* Card Action Strip */}
          <div className="pt-2 border-t border-white/10 flex items-center gap-1.5">
            <button
              type="button"
              onClick={handleVisitClick}
              disabled={loggingVisit}
              className="flex-1 min-h-[40px] px-3 rounded-xl bg-[#FC8019] hover:bg-[#E56E0C] disabled:opacity-60 text-white text-xs font-extrabold inline-flex items-center justify-center gap-1.5 spring-press whitespace-nowrap shadow-sm"
            >
              {loggingVisit ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Plus className="w-3.5 h-3.5" />
              )}
              +1 Visit
            </button>

            <button
              type="button"
              onClick={handleDownloadPng}
              disabled={exportingPng}
              title="Download collector card PNG"
              aria-label={`Download ${pet.name} card as PNG`}
              className="min-w-[40px] min-h-[40px] px-2.5 rounded-xl bg-white/10 hover:bg-white/18 text-slate-100 text-xs font-bold inline-flex items-center justify-center gap-1 spring-press"
            >
              {exportingPng ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Download className="w-3.5 h-3.5" />
              )}
              <span className="hidden sm:inline">PNG</span>
            </button>

            <a
              href={whatsappUrl}
              target="_blank"
              rel="noopener noreferrer"
              title="Share summary on WhatsApp"
              aria-label={`Share ${pet.name} on WhatsApp`}
              className="min-w-[40px] min-h-[40px] rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-200 inline-flex items-center justify-center spring-press"
            >
              <MessageCircle className="w-4 h-4" />
            </a>

            <button
              type="button"
              onClick={() => onInspect(pet, customer)}
              title="Inspect full card & owner details"
              aria-label={`Inspect ${pet.name}`}
              className="min-w-[40px] min-h-[40px] rounded-xl bg-white/10 hover:bg-white/18 text-slate-100 inline-flex items-center justify-center spring-press"
            >
              <Eye className="w-4 h-4" />
            </button>

            {isAdmin && (
              <button
                type="button"
                onClick={() => onEditPet(pet)}
                title="Edit pet card (Manager)"
                aria-label={`Edit ${pet.name}`}
                className="min-w-[40px] min-h-[40px] rounded-xl bg-white/10 hover:bg-white/18 text-amber-200 inline-flex items-center justify-center spring-press"
              >
                <Pencil className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
      </div>
    </article>
  );
}
