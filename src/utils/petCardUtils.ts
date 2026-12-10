import type { CustomerProfile, PetProfile } from '../types';

export type LoyaltyTierId = 'Bronze' | 'Silver' | 'Gold' | 'Platinum';

export interface LoyaltyTierInfo {
  tier: LoyaltyTierId;
  title: string;
  label: string;
  nextMilestone: number | null;
  visitsToNext: number;
  badgeTextColor: string;
  accentHex: string;
  foilSecondaryHex: string;
}

export function getLoyaltyTier(visitCount: number): LoyaltyTierInfo {
  const visits = Math.max(0, Math.round(Number(visitCount) || 0));
  if (visits >= 20) {
    return {
      tier: 'Platinum',
      title: 'Legend',
      label: 'Platinum · Legend',
      nextMilestone: null,
      visitsToNext: 0,
      badgeTextColor: 'text-cyan-200',
      accentHex: '#A5F3FC',
      foilSecondaryHex: '#E0F2FE',
    };
  }
  if (visits >= 10) {
    return {
      tier: 'Gold',
      title: 'VIP',
      label: 'Gold · VIP',
      nextMilestone: 20,
      visitsToNext: 20 - visits,
      badgeTextColor: 'text-amber-200',
      accentHex: '#FCD34D',
      foilSecondaryHex: '#F59E0B',
    };
  }
  if (visits >= 4) {
    return {
      tier: 'Silver',
      title: 'Regular',
      label: 'Silver · Regular',
      nextMilestone: 10,
      visitsToNext: 10 - visits,
      badgeTextColor: 'text-slate-200',
      accentHex: '#E2E8F0',
      foilSecondaryHex: '#94A3B8',
    };
  }
  return {
    tier: 'Bronze',
    title: 'New Paw',
    label: 'Bronze · New Paw',
    nextMilestone: 4,
    visitsToNext: Math.max(1, 4 - visits),
    badgeTextColor: 'text-orange-200',
    accentHex: '#FDBA74',
    foilSecondaryHex: '#C2410C',
  };
}

export type VaccinationStatusKind = 'Up to Date' | 'Due Soon' | 'Overdue' | 'Not Recorded';

export interface VaccinationStatusInfo {
  status: VaccinationStatusKind;
  daysDelta: number | null;
  summary: string;
  formattedDate: string;
}

export function getVaccinationStatus(dueDate: string | undefined | null): VaccinationStatusInfo {
  const cleaned = String(dueDate ?? '').trim();
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(cleaned);
  if (!match) {
    return {
      status: 'Not Recorded',
      daysDelta: null,
      summary: 'No vaccination date recorded',
      formattedDate: 'Not Recorded',
    };
  }

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const due = new Date(year, month - 1, day, 0, 0, 0, 0);
  if (Number.isNaN(due.getTime())) {
    return {
      status: 'Not Recorded',
      daysDelta: null,
      summary: 'Invalid vaccination date',
      formattedDate: 'Not Recorded',
    };
  }

  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
  const diffDays = Math.round((due.getTime() - today.getTime()) / (24 * 60 * 60 * 1000));
  const formattedDate = due.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });

  if (diffDays < 0) {
    const overdueDays = Math.abs(diffDays);
    return {
      status: 'Overdue',
      daysDelta: diffDays,
      summary: `Overdue by ${overdueDays}d (${formattedDate})`,
      formattedDate,
    };
  }

  if (diffDays <= 30) {
    return {
      status: 'Due Soon',
      daysDelta: diffDays,
      summary: diffDays === 0 ? `Due today (${formattedDate})` : `Due in ${diffDays}d (${formattedDate})`,
      formattedDate,
    };
  }

  return {
    status: 'Up to Date',
    daysDelta: diffDays,
    summary: `Valid until ${formattedDate}`,
    formattedDate,
  };
}

export function hasMedicalAlert(medicalCondition: string | undefined | null): boolean {
  const normalized = String(medicalCondition ?? '').trim().toLowerCase();
  if (!normalized) return false;
  if (
    normalized === 'none' ||
    normalized === 'n/a' ||
    normalized === 'na' ||
    normalized === 'nil' ||
    normalized === 'healthy' ||
    normalized.startsWith('none ') ||
    normalized.startsWith('none —') ||
    normalized.startsWith('none -') ||
    normalized.startsWith('no known')
  ) {
    return false;
  }
  return true;
}

export function buildPetWhatsAppUrl(pet: PetProfile, customer: CustomerProfile): string {
  const loyalty = getLoyaltyTier(customer.visitCount);
  const vax = getVaccinationStatus(pet.vaccinationDueDate);
  const lines = [
    `PawOps Pet Collector Card — ${pet.name} (${pet.petType})`,
    `Customer ID: ${customer.id} | Visit #${customer.visitCount} (${loyalty.label})`,
    `Owner: ${customer.name}`,
    `Breed: ${pet.breed}${pet.ageLabel ? ` · ${pet.ageLabel}` : ''}${pet.weightKg ? ` · ${pet.weightKg}` : ''}`,
    `Behaviour: ${pet.behaviour || 'Not noted'}`,
    `Medical: ${pet.medicalCondition || 'None recorded'}`,
    `Vaccination: ${pet.vaccinationName || 'Not specified'} — ${vax.status} (${vax.formattedDate})`,
  ];
  if (customer.emergencyVetName || customer.emergencyVetPhone) {
    lines.push(
      `Emergency Vet: ${customer.emergencyVetName || 'On file'}${
        customer.emergencyVetPhone ? ` (${customer.emergencyVetPhone})` : ''
      }`
    );
  }

  const digits = (customer.phone || '').replace(/[^\d]/g, '');
  const encoded = encodeURIComponent(lines.join('\n'));
  return digits.length >= 8 ? `https://wa.me/${digits}?text=${encoded}` : `https://wa.me/?text=${encoded}`;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number
): string[] {
  const cleaned = text.trim() || '—';
  const words = cleaned.split(/\s+/);
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      current = word;
      if (lines.length === maxLines - 1) break;
    }
  }
  if (current && lines.length < maxLines) {
    lines.push(current);
  }
  // Truncate last line cleanly if text exceeded maxLines
  if (lines.length === maxLines) {
    const lastIdx = maxLines - 1;
    let last = lines[lastIdx];
    if (ctx.measureText(last).width > maxWidth) {
      while (last.length > 4 && ctx.measureText(`${last}…`).width > maxWidth) {
        last = last.slice(0, -1);
      }
      lines[lastIdx] = `${last}…`;
    }
  }
  return lines;
}

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    if (!src) {
      resolve(null);
      return;
    }
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function drawPawFallback(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  accentColor: string,
  initials: string
) {
  ctx.save();
  ctx.fillStyle = accentColor;
  ctx.globalAlpha = 0.14;
  ctx.beginPath();
  ctx.arc(cx, cy, 118, 0, Math.PI * 2);
  ctx.fill();

  ctx.globalAlpha = 0.9;
  ctx.font = '800 92px "Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(initials, cx, cy + 4);
  ctx.restore();
}

export async function downloadPetCardPng(pet: PetProfile, customer: CustomerProfile): Promise<void> {
  const W = 960;
  const H = 1360;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D unavailable');

  const isDog = pet.petType === 'Dog';
  const loyalty = getLoyaltyTier(customer.visitCount);
  const vax = getVaccinationStatus(pet.vaccinationDueDate);
  const medAlert = hasMedicalAlert(pet.medicalCondition);

  // Palette: Dog = Warm Obsidian-Bronze + Gold-Amber Foil; Cat = Deep Slate-Charcoal + Silver-Teal Foil
  const bgStart = isDog ? '#1A130D' : '#0B141A';
  const bgMid = isDog ? '#251B12' : '#12222C';
  const bgEnd = isDog ? '#120D09' : '#081016';
  const frameA = isDog ? '#FDE68A' : '#CCFBF1';
  const frameB = isDog ? '#F59E0B' : '#2DD4BF';
  const frameC = isDog ? '#92400E' : '#64748B';
  const accentText = isDog ? '#FCD34D' : '#5EEAD4';
  const panelFill = isDog ? 'rgba(255, 248, 235, 0.055)' : 'rgba(235, 250, 255, 0.055)';
  const panelStroke = isDog ? 'rgba(251, 191, 36, 0.24)' : 'rgba(94, 234, 212, 0.24)';

  // Outer card background with brushed metallic border
  ctx.save();
  drawRoundedRect(ctx, 0, 0, W, H, 48);
  ctx.clip();

  const baseGrad = ctx.createLinearGradient(0, 0, W, H);
  baseGrad.addColorStop(0, bgStart);
  baseGrad.addColorStop(0.5, bgMid);
  baseGrad.addColorStop(1, bgEnd);
  ctx.fillStyle = baseGrad;
  ctx.fillRect(0, 0, W, H);

  // Holographic iridescent diagonal foil sheen
  const holoGrad = ctx.createLinearGradient(0, 0, W, H * 0.85);
  holoGrad.addColorStop(0, 'rgba(255, 255, 255, 0.0)');
  holoGrad.addColorStop(0.24, isDog ? 'rgba(251, 191, 36, 0.14)' : 'rgba(45, 212, 191, 0.14)');
  holoGrad.addColorStop(0.42, 'rgba(255, 255, 255, 0.12)');
  holoGrad.addColorStop(0.56, isDog ? 'rgba(252, 128, 25, 0.12)' : 'rgba(125, 211, 252, 0.14)');
  holoGrad.addColorStop(0.75, 'rgba(255, 255, 255, 0.03)');
  holoGrad.addColorStop(1, 'rgba(255, 255, 255, 0.0)');
  ctx.fillStyle = holoGrad;
  ctx.fillRect(0, 0, W, H);

  // Subtle foil hairline pattern
  ctx.strokeStyle = isDog ? 'rgba(253, 230, 138, 0.045)' : 'rgba(153, 246, 228, 0.045)';
  ctx.lineWidth = 1.5;
  for (let i = -H; i < W + H; i += 36) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + H * 0.55, H);
    ctx.stroke();
  }

  // Metallic double frame
  const borderGrad = ctx.createLinearGradient(0, 0, W, H);
  borderGrad.addColorStop(0, frameA);
  borderGrad.addColorStop(0.35, frameB);
  borderGrad.addColorStop(0.7, frameC);
  borderGrad.addColorStop(1, frameA);

  drawRoundedRect(ctx, 14, 14, W - 28, H - 28, 38);
  ctx.lineWidth = 8;
  ctx.strokeStyle = borderGrad;
  ctx.stroke();

  drawRoundedRect(ctx, 30, 30, W - 60, H - 60, 28);
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = isDog ? 'rgba(253, 230, 138, 0.32)' : 'rgba(153, 246, 228, 0.32)';
  ctx.stroke();

  // Header serial bar
  ctx.fillStyle = accentText;
  ctx.font = '700 20px "JetBrains Mono", ui-monospace, monospace';
  ctx.textBaseline = 'top';
  ctx.fillText('PAWOPS COLLECTOR PASS', 64, 58);

  ctx.fillStyle = '#F8FAFC';
  ctx.font = '800 30px "JetBrains Mono", ui-monospace, monospace';
  ctx.fillText(customer.id, 64, 88);

  // Right header: Visit # & Tier
  ctx.textAlign = 'right';
  ctx.fillStyle = loyalty.accentHex;
  ctx.font = '800 30px "JetBrains Mono", ui-monospace, monospace';
  ctx.fillText(`VISIT #${customer.visitCount}`, W - 64, 58);

  ctx.fillStyle = 'rgba(241, 245, 249, 0.85)';
  ctx.font = '700 19px "Plus Jakarta Sans", -apple-system, sans-serif';
  ctx.fillText(loyalty.label.toUpperCase(), W - 64, 96);
  ctx.textAlign = 'left';

  // Portrait frame
  const px = 64;
  const py = 148;
  const pw = W - 128;
  const ph = 468;

  ctx.save();
  drawRoundedRect(ctx, px, py, pw, ph, 26);
  ctx.clip();

  const portraitBg = ctx.createLinearGradient(px, py, px + pw, py + ph);
  portraitBg.addColorStop(0, isDog ? '#2B1F14' : '#13242F');
  portraitBg.addColorStop(1, isDog ? '#15100B' : '#0A131A');
  ctx.fillStyle = portraitBg;
  ctx.fillRect(px, py, pw, ph);

  const img = await loadImage(pet.photoUrl);
  if (img && img.naturalWidth > 0 && img.naturalHeight > 0) {
    const imgRatio = img.naturalWidth / img.naturalHeight;
    const boxRatio = pw / ph;
    let drawW = pw;
    let drawH = ph;
    let ox = px;
    let oy = py;
    if (imgRatio > boxRatio) {
      drawH = ph;
      drawW = ph * imgRatio;
      ox = px - (drawW - pw) / 2;
    } else {
      drawW = pw;
      drawH = pw / imgRatio;
      oy = py - (drawH - ph) / 3;
    }
    ctx.drawImage(img, ox, oy, drawW, drawH);
  } else {
    const initials = (pet.name || 'P').slice(0, 2).toUpperCase();
    drawPawFallback(ctx, px + pw / 2, py + ph / 2, accentText, initials);
  }

  // Subtle bottom vignette over portrait for crisp title overlay
  const vig = ctx.createLinearGradient(0, py + ph - 160, 0, py + ph);
  vig.addColorStop(0, 'rgba(9, 13, 18, 0)');
  vig.addColorStop(1, 'rgba(9, 13, 18, 0.88)');
  ctx.fillStyle = vig;
  ctx.fillRect(px, py + ph - 160, pw, 160);

  // Species & Pet Name inside portrait lower bar
  ctx.fillStyle = accentText;
  ctx.font = '800 20px "JetBrains Mono", ui-monospace, monospace';
  ctx.fillText(`${pet.petType.toUpperCase()} EDITION`, px + 28, py + ph - 108);

  ctx.fillStyle = '#FFFFFF';
  ctx.font = '800 50px "Plus Jakarta Sans", -apple-system, sans-serif';
  ctx.fillText(pet.name.slice(0, 22), px + 26, py + ph - 78);

  ctx.textAlign = 'right';
  ctx.fillStyle = 'rgba(241, 245, 249, 0.9)';
  ctx.font = '700 22px "Plus Jakarta Sans", -apple-system, sans-serif';
  const metaRight = [pet.ageLabel, pet.weightKg].filter(Boolean).join(' · ');
  if (metaRight) {
    ctx.fillText(metaRight, px + pw - 26, py + ph - 52);
  }
  ctx.textAlign = 'left';
  ctx.restore();

  // Metallic outline around portrait
  drawRoundedRect(ctx, px, py, pw, ph, 26);
  ctx.lineWidth = 3;
  ctx.strokeStyle = borderGrad;
  ctx.stroke();

  // Breed + Owner Strip
  const stripY = py + ph + 28;
  ctx.fillStyle = '#F8FAFC';
  ctx.font = '700 28px "Plus Jakarta Sans", -apple-system, sans-serif';
  ctx.fillText(pet.breed || 'Mixed Breed', 64, stripY);

  ctx.textAlign = 'right';
  ctx.fillStyle = 'rgba(226, 232, 240, 0.78)';
  ctx.font = '600 22px "Plus Jakarta Sans", -apple-system, sans-serif';
  ctx.fillText(`Owner: ${customer.name}`, W - 64, stripY + 4);
  ctx.textAlign = 'left';

  // Panel 1: Behaviour & Temperament
  const p1Y = stripY + 56;
  const p1H = 154;
  drawRoundedRect(ctx, 64, p1Y, W - 128, p1H, 20);
  ctx.fillStyle = panelFill;
  ctx.fill();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = panelStroke;
  ctx.stroke();

  ctx.fillStyle = accentText;
  ctx.font = '800 18px "JetBrains Mono", ui-monospace, monospace';
  ctx.fillText('BEHAVIOUR & TEMPERAMENT', 90, p1Y + 22);

  ctx.fillStyle = '#F1F5F9';
  ctx.font = '600 24px "Plus Jakarta Sans", -apple-system, sans-serif';
  const behLines = wrapTextLines(ctx, pet.behaviour || 'Calm & friendly. No special handling alerts.', W - 180, 3);
  behLines.forEach((line, idx) => {
    ctx.fillText(line, 90, p1Y + 56 + idx * 31);
  });

  // Panel 2: Medical Condition
  const p2Y = p1Y + p1H + 20;
  const p2H = 154;
  drawRoundedRect(ctx, 64, p2Y, W - 128, p2H, 20);
  ctx.fillStyle = medAlert ? 'rgba(244, 63, 94, 0.11)' : panelFill;
  ctx.fill();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = medAlert ? 'rgba(251, 113, 133, 0.48)' : panelStroke;
  ctx.stroke();

  ctx.fillStyle = medAlert ? '#FDA4AF' : accentText;
  ctx.font = '800 18px "JetBrains Mono", ui-monospace, monospace';
  ctx.fillText(medAlert ? 'MEDICAL CONDITION · ALERT' : 'MEDICAL CONDITION', 90, p2Y + 22);

  ctx.fillStyle = '#F8FAFC';
  ctx.font = '600 24px "Plus Jakarta Sans", -apple-system, sans-serif';
  const medLines = wrapTextLines(
    ctx,
    pet.medicalCondition || 'None recorded — standard care protocol.',
    W - 180,
    3
  );
  medLines.forEach((line, idx) => {
    ctx.fillText(line, 90, p2Y + 56 + idx * 31);
  });

  // Panel 3: Vaccination & Emergency Vet
  const p3Y = p2Y + p2H + 20;
  const p3H = 176;
  drawRoundedRect(ctx, 64, p3Y, W - 128, p3H, 20);
  ctx.fillStyle = panelFill;
  ctx.fill();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = panelStroke;
  ctx.stroke();

  // Left half: Vaccination
  ctx.fillStyle = accentText;
  ctx.font = '800 17px "JetBrains Mono", ui-monospace, monospace';
  ctx.fillText('VACCINATION RECORD', 90, p3Y + 22);

  ctx.fillStyle = '#F8FAFC';
  ctx.font = '700 23px "Plus Jakarta Sans", -apple-system, sans-serif';
  ctx.fillText((pet.vaccinationName || 'Core Vaccine').slice(0, 24), 90, p3Y + 54);

  const vaxColor =
    vax.status === 'Overdue'
      ? '#FCA5A5'
      : vax.status === 'Due Soon'
      ? '#FCD34D'
      : vax.status === 'Up to Date'
      ? '#6EE7B7'
      : '#CBD5E1';
  ctx.fillStyle = vaxColor;
  ctx.font = '700 21px "JetBrains Mono", ui-monospace, monospace';
  ctx.fillText(`${vax.status.toUpperCase()}`, 90, p3Y + 94);

  ctx.fillStyle = 'rgba(226, 232, 240, 0.78)';
  ctx.font = '600 19px "Plus Jakarta Sans", -apple-system, sans-serif';
  ctx.fillText(vax.formattedDate, 90, p3Y + 128);

  // Divider inside Panel 3
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(W / 2 + 10, p3Y + 22);
  ctx.lineTo(W / 2 + 10, p3Y + p3H - 22);
  ctx.stroke();

  // Right half: Emergency Vet & Owner Phone
  const rx = W / 2 + 38;
  ctx.fillStyle = accentText;
  ctx.font = '800 17px "JetBrains Mono", ui-monospace, monospace';
  ctx.fillText('EMERGENCY VET & CONTACT', rx, p3Y + 22);

  ctx.fillStyle = '#F8FAFC';
  ctx.font = '700 22px "Plus Jakarta Sans", -apple-system, sans-serif';
  ctx.fillText((customer.emergencyVetName || 'Not on file').slice(0, 24), rx, p3Y + 54);

  ctx.fillStyle = 'rgba(226, 232, 240, 0.85)';
  ctx.font = '600 20px "JetBrains Mono", ui-monospace, monospace';
  ctx.fillText(customer.emergencyVetPhone || '—', rx, p3Y + 92);

  ctx.fillStyle = 'rgba(203, 213, 225, 0.75)';
  ctx.font = '600 19px "Plus Jakarta Sans", -apple-system, sans-serif';
  ctx.fillText(`Owner: ${customer.phone || '—'}`, rx, p3Y + 128);

  // Footer authenticity line
  ctx.fillStyle = 'rgba(226, 232, 240, 0.56)';
  ctx.font = '600 17px "JetBrains Mono", ui-monospace, monospace';
  ctx.fillText(`PAWOPS MEMBER CARD · SERIAL ${customer.id}-${pet.id}`, 64, H - 64);

  ctx.textAlign = 'right';
  ctx.fillText(new Date().toLocaleDateString('en-IN'), W - 64, H - 64);
  ctx.restore();

  // Trigger download
  const slug = `${pet.name}-${customer.id}`
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  const dataUrl = canvas.toDataURL('image/png');
  const link = document.createElement('a');
  link.href = dataUrl;
  link.download = `${slug || 'pet'}-pawops-card.png`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}
