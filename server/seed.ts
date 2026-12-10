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

function daysFromToday(daysOffset: number): string {
  const target = new Date(Date.now() + daysOffset * 24 * 60 * 60 * 1000);
  const y = target.getFullYear();
  const m = String(target.getMonth() + 1).padStart(2, '0');
  const d = String(target.getDate()).padStart(2, '0');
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
        photoUrl: '',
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
        photoUrl: '',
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
        photoUrl: '',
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
        aiReport: '',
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
    customers: [
      {
        id: 'PAW-1001',
        name: 'Ananya Rao',
        phone: '+91 98450 22190',
        email: 'ananya.rao@example.com',
        visitCount: 14,
        lastVisitAt: minsAgo(90),
        emergencyVetName: 'Cessna Lifeline Vet Clinic',
        emergencyVetPhone: '+91 80 4123 9900',
        notes: 'Prefers WhatsApp photo check-ins around 5 PM. Multi-pet household (cat + dog).',
      },
      {
        id: 'PAW-1002',
        name: 'Vikram Desai',
        phone: '+91 98201 77431',
        email: 'vikram.desai@example.com',
        visitCount: 6,
        lastVisitAt: minsAgo(60 * 24 * 3),
        emergencyVetName: 'Indiranagar Pet Care & Diagnostics',
        emergencyVetPhone: '+91 80 2528 4411',
        notes: 'Visits every alternate weekend for grooming & grain-free kibble restocks.',
      },
      {
        id: 'PAW-1003',
        name: 'Meera Krishnan',
        phone: '+91 99002 61845',
        email: 'meera.krishnan@example.com',
        visitCount: 22,
        lastVisitAt: minsAgo(60 * 24 * 6),
        emergencyVetName: 'PRECIOUS PAWS Feline Hospital',
        emergencyVetPhone: '+91 80 4092 1188',
        notes: 'Platinum member — always books Suite 1 or Suite 2 for long weekends.',
      },
    ],
    pets: [
      {
        id: 'PET-1001',
        customerId: 'PAW-1001',
        petType: 'Cat',
        name: 'Miso',
        breed: 'British Shorthair',
        ageLabel: '2 yrs 4 mos',
        weightKg: '4.3 kg',
        behaviour: 'Calm, gentle, loves quiet window perches & chin scratches. Shy around barking dogs.',
        medicalCondition: 'Mild chicken sensitivity — feed salmon or white-fish wet pouches only.',
        vaccinationName: 'Tricat Trio + Rabies',
        vaccinationDueDate: daysFromToday(142),
        photoUrl: '/src/assets/images/pet_british_shorthair_miso_1796900667503.jpg',
      },
      {
        id: 'PET-1002',
        customerId: 'PAW-1001',
        petType: 'Dog',
        name: 'Bruno',
        breed: 'Golden Retriever',
        ageLabel: '3 yrs 8 mos',
        weightKg: '29.5 kg',
        behaviour: 'Super friendly, food-motivated, loves belly rubs. Pulls lightly on leash at entry.',
        medicalCondition: 'Seasonal ear sensitivity — dry ears thoroughly after bath or grooming.',
        vaccinationName: 'DHPPi + Rabies + Kennel Cough',
        vaccinationDueDate: daysFromToday(95),
        photoUrl: '/src/assets/images/pet_golden_retriever_bruno_1796900669721.jpg',
      },
      {
        id: 'PET-1003',
        customerId: 'PAW-1002',
        petType: 'Dog',
        name: 'Koda',
        breed: 'Shiba Inu',
        ageLabel: '1 yr 10 mos',
        weightKg: '10.4 kg',
        behaviour: 'Alert, independent, vocal during nail trims. Responds great to freeze-dried treats.',
        medicalCondition: 'None reported — healthy coat & appetite.',
        vaccinationName: '7-in-1 Booster + Rabies',
        vaccinationDueDate: daysFromToday(14),
        photoUrl: '/src/assets/images/pet_shiba_inu_koda_1796900668171.jpg',
      },
      {
        id: 'PET-1004',
        customerId: 'PAW-1003',
        petType: 'Cat',
        name: 'Luna',
        breed: 'Seal-Point Siamese',
        ageLabel: '4 yrs 2 mos',
        weightKg: '3.8 kg',
        behaviour: 'Chatty, affectionate, curious explorer. Prefers slow introductions in carrier.',
        medicalCondition: 'Asthma history — keep room dust-free & avoid scented sprays near suite.',
        vaccinationName: 'FVRCP Annual Booster',
        vaccinationDueDate: daysFromToday(-8),
        photoUrl: '/src/assets/images/pet_siamese_luna_1796900668342.jpg',
      },
    ],
  };
}
