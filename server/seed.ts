import type { PawOpsState } from '../src/types.ts';

function minsAgo(minutes: number): string {
  return new Date(Date.now() - minutes * 60 * 1000).toISOString();
}

function todayDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function offsetFromNow(minutesOffset: number): { date: string; dueTime: string; dueIso: string } {
  const target = new Date(Date.now() + minutesOffset * 60 * 1000);
  const y = target.getFullYear();
  const m = String(target.getMonth() + 1).padStart(2, '0');
  const d = String(target.getDate()).padStart(2, '0');
  const hh = String(target.getHours()).padStart(2, '0');
  const mm = String(target.getMinutes()).padStart(2, '0');
  return {
    date: `${y}-${m}-${d}`,
    dueTime: `${hh}:${mm}`,
    dueIso: target.toISOString(),
  };
}

export function createInitialSeed(): PawOpsState {
  const upcomingTaskTime = offsetFromNow(45);
  const overdueTaskTime = offsetFromNow(-40);
  const today = todayDate();

  return {
    employees: [
      {
        id: 'EMP-01',
        name: 'Meera Nair',
        roleTitle: 'Store Manager & Boarding Ops',
        hierarchyTier: 2,
        hierarchyLabel: 'Store Manager',
        reportsTo: 'Founder / Director',
        status: 'On Duty',
        statusNote: 'Overseeing afternoon check-ins and supplier delivery',
        photoUrl: '/src/assets/images/emp_meera_1796737775153.jpg',
      },
      {
        id: 'EMP-02',
        name: 'Aarav Menon',
        roleTitle: 'Cat Boarding Shift Lead',
        hierarchyTier: 3,
        hierarchyLabel: 'Shift Lead',
        reportsTo: 'Meera Nair',
        status: 'On Duty',
        statusNote: 'Managing Suite 1 & Suite 2 afternoon care rounds',
        photoUrl: '/src/assets/images/emp_aarav_1796737773821.jpg',
      },
      {
        id: 'EMP-03',
        name: 'Priya Sharma',
        roleTitle: 'Feline Care Specialist',
        hierarchyTier: 4,
        hierarchyLabel: 'Cat Care Specialist',
        reportsTo: 'Aarav Menon',
        status: 'On Break',
        statusNote: 'Back on floor at 2:30 PM for grooming & feeding prep',
        photoUrl: '/src/assets/images/emp_priya_1796737774823.jpg',
      },
    ],
    checkins: [
      {
        id: 'CHK-01',
        staffName: 'Meera Nair',
        date: today,
        status: 'Clocked In',
        clockInAt: minsAgo(210),
        clockOutAt: '',
        startNote: 'Opened storefront, checked thermostat in cat suites, expecting salmon kibble delivery.',
        occurredAt: minsAgo(210),
        recordedAt: minsAgo(210),
        loggedByManager: false,
        managerName: '',
      },
      {
        id: 'CHK-02',
        staffName: 'Aarav Menon',
        date: today,
        status: 'Clocked In',
        clockInAt: minsAgo(155),
        clockOutAt: '',
        startNote: 'Completed morning litter audit across occupied suites and sanitized Suite 3.',
        occurredAt: minsAgo(155),
        recordedAt: minsAgo(155),
        loggedByManager: false,
        managerName: '',
      },
    ],
    suites: [
      {
        id: 'S-01',
        name: 'Suite 1 • Cozy Cabin',
        status: 'Occupied',
        guestCat: 'Miso (British Shorthair)',
        parentEmail: 'ananya.rao@example.com',
        careInstructions:
          'Half pouch wet salmon AM/PM with fresh filtered water. Enjoys quiet window perch and gentle chin scratches.',
        lastCheckAt: minsAgo(28),
        lastAction: 'Fed & Watered',
        photoUrl: '/src/assets/images/suite_cozy_cabin_1796735194430.jpg',
        aiReport:
          'Miso finished her morning salmon portion eagerly and is now resting peacefully on her cream felt cushion by the sunlit cabin window. Her water bowl has been refreshed and she is completely relaxed and settling in wonderfully.',
        logs: [
          {
            id: 'log-101',
            action: 'Fed & Watered',
            staff: 'Meera Nair',
            timestamp: minsAgo(28),
            occurredAt: minsAgo(28),
            recordedAt: minsAgo(28),
            loggedByManager: false,
          },
          {
            id: 'log-100',
            action: 'Play & Check',
            staff: 'Aarav Menon',
            timestamp: minsAgo(165),
            occurredAt: minsAgo(165),
            recordedAt: minsAgo(165),
            loggedByManager: false,
          },
        ],
      },
      {
        id: 'S-02',
        name: 'Suite 2 • Sunlit Loft',
        status: 'Occupied',
        guestCat: 'Oreo (Domestic Tuxedo)',
        parentEmail: 'karthik.dev@example.com',
        careInstructions:
          'Sensitive-stomach grain-free kibble only. Scoop bentonite litter twice per shift and refresh calming diffuser.',
        lastCheckAt: minsAgo(74),
        lastAction: 'Litter Cleaned',
        photoUrl: '/src/assets/images/suite_sunlit_loft_1796735238036.jpg',
        aiReport: '',
        logs: [
          {
            id: 'log-201',
            action: 'Litter Cleaned',
            staff: 'Aarav Menon',
            timestamp: minsAgo(74),
            occurredAt: minsAgo(74),
            recordedAt: minsAgo(74),
            loggedByManager: false,
          },
        ],
      },
      {
        id: 'S-03',
        name: 'Suite 3 • Garden Perch',
        status: 'Vacant',
        guestCat: '',
        parentEmail: '',
        careInstructions:
          'Deep sanitized and aired out. Fresh liners ready for 4:00 PM boarding check-in.',
        lastCheckAt: minsAgo(140),
        lastAction: 'Sanitized',
        photoUrl: '',
        aiReport: '',
        logs: [],
      },
    ],
    inventory: [
      {
        id: 'SKU-101',
        name: 'Bentonite Clumping Litter (10kg)',
        category: 'Litter',
        stock: 6,
        minThreshold: 4,
        photoUrl: '/src/assets/images/sku_bentonite_litter_1796735203265.jpg',
        verifiedAt: minsAgo(95),
      },
      {
        id: 'SKU-102',
        name: 'Grain-Free Salmon Kibble (2kg)',
        category: 'Cat Food',
        stock: 3,
        minThreshold: 5,
        photoUrl: '/src/assets/images/sku_salmon_kibble_1796735219281.jpg',
        verifiedAt: minsAgo(180),
      },
      {
        id: 'SKU-103',
        name: 'Stainless Deshedding Comb',
        category: 'Grooming',
        stock: 8,
        minThreshold: 3,
        photoUrl: '/src/assets/images/sku_deshedding_comb_1796735200646.jpg',
        verifiedAt: minsAgo(240),
      },
      {
        id: 'SKU-104',
        name: 'Feliway Calming Diffuser Refill',
        category: 'Boarding Gear',
        stock: 2,
        minThreshold: 3,
        photoUrl: '/src/assets/images/sku_calming_diffuser_1796735198013.jpg',
        verifiedAt: minsAgo(55),
      },
    ],
    roster: [
      {
        id: 'TSK-01',
        title: 'Evening Wet Feed & Fresh Water (All Occupied Suites)',
        assignedTo: 'Meera Nair',
        date: upcomingTaskTime.date || today,
        dueTime: upcomingTaskTime.dueTime,
        dueIso: upcomingTaskTime.dueIso,
        completed: false,
        completedAt: null,
        occurredAt: null,
        recordedAt: null,
        completedBy: '',
        loggedByManager: false,
      },
      {
        id: 'TSK-02',
        title: 'Sanitize Boarding Carriers & Restock Front Retail Shelf',
        assignedTo: 'Aarav Menon',
        date: overdueTaskTime.date || today,
        dueTime: overdueTaskTime.dueTime,
        dueIso: overdueTaskTime.dueIso,
        completed: false,
        completedAt: null,
        occurredAt: null,
        recordedAt: null,
        completedBy: '',
        loggedByManager: false,
      },
    ],
    handovers: [
      {
        id: 'HO-01',
        staff: 'Aarav Menon',
        notes:
          'Miso ate full morning salmon portion. Grain-Free Salmon Kibble and Feliway refills are below reorder minimum — flagged for supplier restock.',
        timestamp: minsAgo(115),
      },
    ],
    activity: [
      {
        id: 'ACT-01',
        type: 'suite',
        message: 'Logged Fed & Watered for Suite 1 • Cozy Cabin',
        staff: 'Meera Nair',
        timestamp: minsAgo(28),
      },
      {
        id: 'ACT-02',
        type: 'inventory',
        message: 'Verified shelf count for Feliway Calming Diffuser Refill (2 units)',
        staff: 'Meera Nair',
        timestamp: minsAgo(55),
      },
      {
        id: 'ACT-03',
        type: 'suite',
        message: 'Logged Litter Cleaned for Suite 2 • Sunlit Loft',
        staff: 'Aarav Menon',
        timestamp: minsAgo(74),
      },
      {
        id: 'ACT-04',
        type: 'handover',
        message: 'Logged morning shift handover notes',
        staff: 'Aarav Menon',
        timestamp: minsAgo(115),
      },
    ],
    clientTickets: [
      {
        id: 'TKT-01',
        suiteId: 'S-01',
        suiteName: 'Suite 1 • Cozy Cabin',
        guestCat: 'Miso (British Shorthair)',
        clientEmail: 'ananya.rao@example.com',
        inquiry: 'Hi team, did Miso eat her morning salmon portion alright today?',
        draftReply:
          'Hello Ananya, Miso ate her full morning salmon portion eagerly and has been enjoying the sunlit window perch in Suite 1. Her fresh water was also refreshed and she is completely settled.',
        status: 'Auto-Replied',
        escalationReason: 'Routine feeding status confirmation answered directly from live suite logs.',
        escalationProbability: 0.08,
        createdAt: minsAgo(22),
        resolvedAt: minsAgo(22),
        handledBy: 'Ops Copilot',
      },
    ],
  };
}
