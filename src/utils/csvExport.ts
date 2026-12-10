import type { PawOpsState } from '../types';

function escapeCsvCell(value: unknown): string {
  const str = String(value ?? '');
  const formulaSafe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  if (formulaSafe !== str || /[",\r\n]/.test(formulaSafe)) {
    return `"${formulaSafe.replace(/"/g, '""')}"`;
  }
  return formulaSafe;
}

function buildCsv(headers: string[], rows: Array<Array<unknown>>): string {
  const lines = [
    headers.map(escapeCsvCell).join(','),
    ...rows.map((row) => row.map(escapeCsvCell).join(',')),
  ];
  return `\uFEFF${lines.join('\r\n')}`;
}

function triggerDownload(filename: string, csvContent: string): void {
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function exportAllPawOpsCsv(state: PawOpsState): { fileCount: number; filenames: string[] } {
  const now = new Date();
  const dateTag = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
    now.getDate()
  ).padStart(2, '0')}`;

  // 1. Suites & Care Logs CSV
  const suiteRows: Array<Array<unknown>> = [];
  for (const suite of state.suites || []) {
    if (!suite.logs || suite.logs.length === 0) {
      suiteRows.push([
        suite.id,
        suite.name,
        suite.status,
        suite.guestCat || '',
        suite.parentEmail || '',
        suite.lastAction,
        suite.lastCheckAt,
        '',
        '',
        '',
        '',
      ]);
    } else {
      for (const log of suite.logs) {
        suiteRows.push([
          suite.id,
          suite.name,
          suite.status,
          suite.guestCat || '',
          suite.parentEmail || '',
          log.action,
          log.occurredAt || log.timestamp,
          log.recordedAt || log.timestamp,
          log.staff,
          log.loggedByManager ? 'Yes' : 'No',
          log.managerName || '',
        ]);
      }
    }
  }
  const suitesCsv = buildCsv(
    [
      'Suite ID',
      'Suite Name',
      'Status',
      'Guest Cat',
      'Parent Email',
      'Care Action',
      'Occurred At',
      'Recorded At',
      'Staff',
      'Logged By Manager',
      'Manager Name',
    ],
    suiteRows
  );

  // 2. Inventory Stock CSV
  const inventoryCsv = buildCsv(
    ['SKU ID', 'Product Name', 'Category', 'Current Stock', 'Min Threshold', 'Stock Health', 'Last Verified At'],
    (state.inventory || []).map((item) => [
      item.id,
      item.name,
      item.category,
      item.stock,
      item.minThreshold,
      item.stock <= item.minThreshold ? 'LOW STOCK' : 'Healthy',
      item.verifiedAt,
    ])
  );

  // 3. Staff Check-Ins & Roster Tasks CSV
  const staffRows: Array<Array<unknown>> = [];
  for (const ci of state.checkins || []) {
    staffRows.push([
      'Shift Check-In',
      ci.id,
      ci.staffName,
      ci.date,
      ci.status,
      ci.clockInAt,
      ci.clockOutAt || '',
      ci.occurredAt || ci.clockInAt,
      ci.recordedAt || ci.clockInAt,
      ci.loggedByManager ? 'Yes' : 'No',
      ci.managerName || '',
      ci.startNote || '',
    ]);
  }
  for (const task of state.roster || []) {
    staffRows.push([
      'Roster Task',
      task.id,
      task.assignedTo,
      task.date,
      task.completed ? 'Completed' : 'Open',
      task.dueTime,
      task.completedAt || '',
      task.occurredAt || task.completedAt || '',
      task.recordedAt || task.completedAt || '',
      task.loggedByManager ? 'Yes' : 'No',
      task.completedBy || '',
      task.title,
    ]);
  }
  const staffCsv = buildCsv(
    [
      'Record Type',
      'ID',
      'Staff Name',
      'Date',
      'Status',
      'Clock In / Due Time',
      'Clock Out / Completed At',
      'Occurred At',
      'Recorded At',
      'Logged By Manager',
      'Handled By / Manager',
      'Note / Task Title',
    ],
    staffRows
  );

  // 4. Handover & Audit Feed CSV
  const auditRows: Array<Array<unknown>> = [];
  for (const ho of state.handovers || []) {
    auditRows.push(['Handover Note', ho.id, ho.staff, ho.timestamp, 'Logged', ho.notes]);
  }
  for (const act of state.activity || []) {
    auditRows.push(['Audit Feed', act.id, act.staff, act.timestamp, act.type, act.message]);
  }
  const handoverCsv = buildCsv(
    ['Section', 'ID', 'Staff', 'Timestamp', 'Category / Status', 'Details'],
    auditRows
  );

  // 5. Customers & Pet Collector Cards CSV
  const customerById = new Map((state.customers || []).map((c) => [c.id, c]));
  const customersCsv = buildCsv(
    [
      'Customer ID',
      'Owner Name',
      'Phone',
      'Email',
      'Visit Count',
      'Last Visit At',
      'Emergency Vet Clinic',
      'Emergency Vet Phone',
      'Notes',
    ],
    (state.customers || []).map((c) => [
      c.id,
      c.name,
      c.phone,
      c.email,
      c.visitCount,
      c.lastVisitAt,
      c.emergencyVetName,
      c.emergencyVetPhone,
      c.notes,
    ])
  );

  const petsCsv = buildCsv(
    [
      'Pet ID',
      'Customer ID',
      'Owner Name',
      'Owner Visits',
      'Pet Type',
      'Pet Name',
      'Breed',
      'Age',
      'Weight',
      'Behaviour',
      'Medical Condition',
      'Vaccination',
      'Vaccination Due Date',
    ],
    (state.pets || []).map((p) => {
      const owner = customerById.get(p.customerId);
      return [
        p.id,
        p.customerId,
        owner?.name || '',
        owner?.visitCount ?? 0,
        p.petType,
        p.name,
        p.breed,
        p.ageLabel,
        p.weightKg,
        p.behaviour,
        p.medicalCondition,
        p.vaccinationName,
        p.vaccinationDueDate,
      ];
    })
  );

  const files = [
    { name: `pawops-suites-care-logs-${dateTag}.csv`, content: suitesCsv },
    { name: `pawops-inventory-stock-${dateTag}.csv`, content: inventoryCsv },
    { name: `pawops-staff-checkins-tasks-${dateTag}.csv`, content: staffCsv },
    { name: `pawops-handover-audit-feed-${dateTag}.csv`, content: handoverCsv },
    { name: `pawops-customers-${dateTag}.csv`, content: customersCsv },
    { name: `pawops-pets-${dateTag}.csv`, content: petsCsv },
  ];

  files.forEach((f, idx) => {
    window.setTimeout(() => triggerDownload(f.name, f.content), idx * 180);
  });

  return {
    fileCount: files.length,
    filenames: files.map((f) => f.name),
  };
}
