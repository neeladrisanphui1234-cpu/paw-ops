import type { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import type {
  ActivityEntry,
  CatSuite,
  CustomerProfile,
  EmployeeCard,
  HandoverEntry,
  HierarchyLabel,
  InventoryItem,
  PawOpsState,
  PetProfile,
  RosterTask,
  ShiftCheckIn,
  SuiteLastAction,
} from '../types';
import { getLocalDateString } from '../utils/timeUtils';

const HIERARCHY_TIER_MAP: Record<HierarchyLabel, number> = {
  Director: 1,
  'Store Manager': 2,
  'Shift Lead': 3,
  'Cat Care Specialist': 4,
  'Retail Associate': 5,
};

function shortUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID().replace(/-/g, '').slice(0, 10);
  }
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`.slice(0, 10);
}

function safeId(raw: string, fallbackPrefix: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 64);
  return cleaned || `${fallbackPrefix}-${shortUuid()}`;
}

function clampStr(val: string | undefined | null, maxLen: number): string {
  return String(val ?? '').trim().slice(0, maxLen);
}

function clampNonEmpty(val: string | undefined | null, maxLen: number, fallback: string): string {
  const trimmed = clampStr(val, maxLen);
  return trimmed.length > 0 ? trimmed : fallback;
}

function tsMs(iso: string | undefined | null): number {
  const parsed = Date.parse(iso || '');
  return Number.isNaN(parsed) ? 0 : parsed;
}

export async function upsertUserProfile(user: User): Promise<void> {
  const path = `users/${user.uid}`;
  const ref = doc(db, 'users', user.uid);
  try {
    const existing = await getDoc(ref);
    const displayName = clampNonEmpty(user.displayName, 100, 'PawOps Staff');
    const email = clampNonEmpty(user.email, 160, 'staff@pawops.local');
    const photoURL = clampStr(user.photoURL, 500);

    if (!existing.exists()) {
      await setDoc(ref, {
        uid: user.uid,
        displayName,
        email,
        photoURL,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        displayName,
        email,
        photoURL,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function bootstrapWorkspaceIfNeeded(uid: string, seed: PawOpsState): Promise<void> {
  const metaPath = `users/${uid}/meta/bootstrap`;
  const metaRef = doc(db, 'users', uid, 'meta', 'bootstrap');
  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(metaRef);
      if (snap.exists()) return;

      const nowTs = serverTimestamp();
      tx.set(metaRef, {
        ownerId: uid,
        seeded: true,
        createdAt: nowTs,
      });

      for (const emp of seed.employees.slice(0, 40)) {
        const id = safeId(emp.id, 'EMP');
        const label = HIERARCHY_TIER_MAP[emp.hierarchyLabel] ? emp.hierarchyLabel : 'Cat Care Specialist';
        tx.set(doc(db, 'users', uid, 'employees', id), {
          id,
          ownerId: uid,
          name: clampNonEmpty(emp.name, 80, 'Staff Member'),
          roleTitle: clampNonEmpty(emp.roleTitle, 80, 'Store Associate'),
          hierarchyTier: HIERARCHY_TIER_MAP[label],
          hierarchyLabel: label,
          reportsTo: clampStr(emp.reportsTo, 80),
          status: emp.status,
          statusNote: clampStr(emp.statusNote, 160),
          photoUrl: clampStr(emp.photoUrl, 200000),
          createdAt: nowTs,
          updatedAt: nowTs,
        });
      }

      for (const ci of seed.checkins.filter((c) => c.status === 'Clocked In').slice(0, 40)) {
        const id = safeId(ci.id, 'CHK');
        const isoNow = new Date().toISOString();
        tx.set(doc(db, 'users', uid, 'checkins', id), {
          id,
          ownerId: uid,
          staffName: clampNonEmpty(ci.staffName, 80, 'Staff'),
          date: clampNonEmpty(ci.date, 20, getLocalDateString()),
          status: 'Clocked In',
          clockInAt: clampNonEmpty(ci.clockInAt, 64, isoNow),
          clockOutAt: '',
          startNote: clampStr(ci.startNote, 240),
          occurredAt: clampNonEmpty(ci.occurredAt || ci.clockInAt, 64, isoNow),
          recordedAt: clampNonEmpty(ci.recordedAt || ci.clockInAt, 64, isoNow),
          loggedByManager: Boolean(ci.loggedByManager),
          managerName: clampStr(ci.managerName, 80),
          createdAt: nowTs,
          updatedAt: nowTs,
        });
      }

      for (const suite of seed.suites.slice(0, 40)) {
        const id = safeId(suite.id, 'S');
        tx.set(doc(db, 'users', uid, 'suites', id), {
          id,
          ownerId: uid,
          name: clampNonEmpty(suite.name, 80, 'Cat Suite'),
          status: suite.status,
          guestCat: clampStr(suite.guestCat, 80),
          parentEmail: clampStr(suite.parentEmail, 160),
          careInstructions: clampStr(suite.careInstructions, 360),
          lastCheckAt: clampNonEmpty(suite.lastCheckAt, 64, new Date().toISOString()),
          lastAction: clampNonEmpty(suite.lastAction, 64, 'Checked'),
          photoUrl: clampStr(suite.photoUrl, 250000),
          aiReport: clampStr(suite.aiReport, 700),
          logs: (suite.logs || []).slice(0, 20),
          createdAt: nowTs,
          updatedAt: nowTs,
        });
      }

      for (const item of seed.inventory.slice(0, 60)) {
        const id = safeId(item.id, 'SKU');
        tx.set(doc(db, 'users', uid, 'inventory', id), {
          id,
          ownerId: uid,
          name: clampNonEmpty(item.name, 100, 'Pet Item'),
          category: item.category,
          stock: Math.max(0, Math.min(10000, Math.round(item.stock))),
          minThreshold: Math.max(1, Math.min(1000, Math.round(item.minThreshold))),
          photoUrl: clampStr(item.photoUrl, 250000),
          verifiedAt: clampNonEmpty(item.verifiedAt, 64, new Date().toISOString()),
          createdAt: nowTs,
          updatedAt: nowTs,
        });
      }

      for (const task of seed.roster.slice(0, 60)) {
        const id = safeId(task.id, 'TSK');
        tx.set(doc(db, 'users', uid, 'roster', id), {
          id,
          ownerId: uid,
          title: clampNonEmpty(task.title, 140, 'Shift Task'),
          assignedTo: clampNonEmpty(task.assignedTo, 80, 'Staff'),
          date: clampNonEmpty(task.date, 20, getLocalDateString()),
          dueTime: clampNonEmpty(task.dueTime, 16, '18:00'),
          dueIso: clampNonEmpty(task.dueIso, 64, new Date().toISOString()),
          completed: Boolean(task.completed),
          completedAt: task.completedAt ? clampStr(task.completedAt, 64) : null,
          occurredAt: task.occurredAt ? clampStr(task.occurredAt, 64) : null,
          recordedAt: task.recordedAt ? clampStr(task.recordedAt, 64) : null,
          completedBy: clampStr(task.completedBy, 80),
          loggedByManager: Boolean(task.loggedByManager),
          createdAt: nowTs,
          updatedAt: nowTs,
        });
      }

      for (const ho of seed.handovers.slice(0, 30)) {
        const id = safeId(ho.id, 'HO');
        tx.set(doc(db, 'users', uid, 'handovers', id), {
          id,
          ownerId: uid,
          staff: clampNonEmpty(ho.staff, 80, 'Staff'),
          notes: clampNonEmpty(ho.notes, 600, 'Shift handover logged.'),
          timestamp: clampNonEmpty(ho.timestamp, 64, new Date().toISOString()),
          createdAt: nowTs,
        });
      }

      for (const act of seed.activity.slice(0, 40)) {
        const id = safeId(act.id, 'ACT');
        tx.set(doc(db, 'users', uid, 'activity', id), {
          id,
          ownerId: uid,
          type: act.type,
          message: clampNonEmpty(act.message, 240, 'Activity logged'),
          staff: clampNonEmpty(act.staff, 80, 'Staff'),
          timestamp: clampNonEmpty(act.timestamp, 64, new Date().toISOString()),
          createdAt: nowTs,
        });
      }
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, metaPath);
  }
}

export async function bootstrapClientsIfNeeded(uid: string, seed: PawOpsState): Promise<void> {
  const metaPath = `users/${uid}/meta/clientsBootstrap`;
  const metaRef = doc(db, 'users', uid, 'meta', 'clientsBootstrap');
  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(metaRef);
      if (snap.exists()) return;

      const nowTs = serverTimestamp();
      tx.set(metaRef, {
        ownerId: uid,
        seeded: true,
        createdAt: nowTs,
      });

      const validCustomerIds = new Set<string>();
      for (const c of (seed.customers || []).slice(0, 40)) {
        const id = safeId(c.id, 'PAW');
        validCustomerIds.add(id);
        tx.set(doc(db, 'users', uid, 'customers', id), {
          id,
          ownerId: uid,
          name: clampNonEmpty(c.name, 80, 'Customer'),
          phone: clampStr(c.phone, 32),
          email: clampStr(c.email, 160),
          visitCount: Math.max(0, Math.min(10000, Math.round(Number(c.visitCount ?? 0)))),
          lastVisitAt: clampStr(c.lastVisitAt, 64),
          emergencyVetName: clampStr(c.emergencyVetName, 120),
          emergencyVetPhone: clampStr(c.emergencyVetPhone, 32),
          notes: clampStr(c.notes, 400),
          createdAt: nowTs,
          updatedAt: nowTs,
        });
      }

      for (const p of (seed.pets || []).slice(0, 60)) {
        const custId = safeId(p.customerId, 'PAW');
        if (!validCustomerIds.has(custId)) continue;
        const id = safeId(p.id, 'PET');
        tx.set(doc(db, 'users', uid, 'pets', id), {
          id,
          ownerId: uid,
          customerId: custId,
          petType: p.petType === 'Cat' ? 'Cat' : 'Dog',
          name: clampNonEmpty(p.name, 80, 'Pet'),
          breed: clampNonEmpty(p.breed, 80, 'Mixed Breed'),
          ageLabel: clampStr(p.ageLabel, 40),
          weightKg: clampStr(p.weightKg, 20),
          behaviour: clampStr(p.behaviour, 240),
          medicalCondition: clampStr(p.medicalCondition, 300),
          vaccinationName: clampStr(p.vaccinationName, 100),
          vaccinationDueDate: /^\d{4}-\d{2}-\d{2}$/.test(p.vaccinationDueDate || '')
            ? p.vaccinationDueDate
            : '',
          photoUrl: clampStr(p.photoUrl, 250000),
          createdAt: nowTs,
          updatedAt: nowTs,
        });
      }
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, metaPath);
  }
}

export function subscribeWorkspace(
  uid: string,
  callbacks: {
    onEmployees: (items: EmployeeCard[]) => void;
    onCheckIns: (items: ShiftCheckIn[]) => void;
    onSuites: (items: CatSuite[]) => void;
    onInventory: (items: InventoryItem[]) => void;
    onRoster: (items: RosterTask[]) => void;
    onHandovers: (items: HandoverEntry[]) => void;
    onActivity: (items: ActivityEntry[]) => void;
    onCustomers: (items: CustomerProfile[]) => void;
    onPets: (items: PetProfile[]) => void;
    onError: (err: Error) => void;
  }
): () => void {
  const unsubs: Unsubscribe[] = [];

  const watchCol = <T,>(
    colName: string,
    onData: (docs: T[]) => void,
    sortFn?: (a: T, b: T) => number,
    mapDoc?: (raw: Record<string, unknown>) => T
  ) => {
    const path = `users/${uid}/${colName}`;
    const q = query(
      collection(db, 'users', uid, colName),
      where('ownerId', '==', uid),
      limit(500)
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs.map((d) =>
          mapDoc ? mapDoc(d.data() as Record<string, unknown>) : (d.data() as T)
        );
        if (sortFn) list.sort(sortFn);
        onData(list);
      },
      (err) => {
        try {
          handleFirestoreError(err, OperationType.LIST, path);
        } catch (wrapped) {
          callbacks.onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
        }
      }
    );
    unsubs.push(unsub);
  };

  watchCol<EmployeeCard>('employees', callbacks.onEmployees, (a, b) =>
    a.hierarchyTier !== b.hierarchyTier ? a.hierarchyTier - b.hierarchyTier : a.name.localeCompare(b.name)
  );
  watchCol<ShiftCheckIn>('checkins', callbacks.onCheckIns, (a, b) =>
    tsMs(b.clockInAt) - tsMs(a.clockInAt)
  );
  watchCol<CatSuite>('suites', callbacks.onSuites, (a, b) => a.id.localeCompare(b.id));
  watchCol<InventoryItem>('inventory', callbacks.onInventory, (a, b) => a.id.localeCompare(b.id));
  watchCol<RosterTask>('roster', callbacks.onRoster, (a, b) => tsMs(a.dueIso) - tsMs(b.dueIso));
  watchCol<HandoverEntry>('handovers', callbacks.onHandovers, (a, b) =>
    tsMs(b.timestamp) - tsMs(a.timestamp)
  );
  watchCol<ActivityEntry>('activity', callbacks.onActivity, (a, b) =>
    tsMs(b.timestamp) - tsMs(a.timestamp)
  );
  watchCol<CustomerProfile>('customers', callbacks.onCustomers, (a, b) =>
    b.id.localeCompare(a.id)
  );
  watchCol<PetProfile>('pets', callbacks.onPets, (a, b) =>
    a.customerId !== b.customerId
      ? a.customerId.localeCompare(b.customerId)
      : a.name.localeCompare(b.name)
  );

  return () => {
    unsubs.forEach((u) => u());
  };
}

// --- Granular CRUD Writers (100% aligned with firestore.rules) ---

export async function fsAddActivity(
  uid: string,
  entry: Omit<ActivityEntry, 'id' | 'timestamp'>
): Promise<void> {
  const id = `ACT-${shortUuid()}`;
  const path = `users/${uid}/activity/${id}`;
  try {
    await setDoc(doc(db, 'users', uid, 'activity', id), {
      id,
      ownerId: uid,
      type: entry.type,
      message: clampNonEmpty(entry.message, 240, 'Action logged'),
      staff: clampNonEmpty(entry.staff, 80, 'Staff'),
      timestamp: new Date().toISOString(),
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function fsCreateEmployee(uid: string, emp: EmployeeCard): Promise<void> {
  const id = safeId(emp.id, 'EMP');
  const path = `users/${uid}/employees/${id}`;
  const label = HIERARCHY_TIER_MAP[emp.hierarchyLabel] ? emp.hierarchyLabel : 'Cat Care Specialist';
  try {
    await setDoc(doc(db, 'users', uid, 'employees', id), {
      id,
      ownerId: uid,
      name: clampNonEmpty(emp.name, 80, 'Staff Member'),
      roleTitle: clampNonEmpty(emp.roleTitle, 80, 'Store Associate'),
      hierarchyTier: HIERARCHY_TIER_MAP[label],
      hierarchyLabel: label,
      reportsTo: clampStr(emp.reportsTo, 80),
      status: emp.status,
      statusNote: clampStr(emp.statusNote, 160),
      photoUrl: clampStr(emp.photoUrl, 200000),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function fsUpdateEmployee(
  uid: string,
  employeeId: string,
  patch: Partial<Omit<EmployeeCard, 'id'>>
): Promise<void> {
  const path = `users/${uid}/employees/${employeeId}`;
  const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (patch.name !== undefined) payload.name = clampNonEmpty(patch.name, 80, 'Staff Member');
  if (patch.roleTitle !== undefined) payload.roleTitle = clampNonEmpty(patch.roleTitle, 80, 'Associate');
  if (patch.hierarchyLabel !== undefined && HIERARCHY_TIER_MAP[patch.hierarchyLabel]) {
    payload.hierarchyLabel = patch.hierarchyLabel;
    payload.hierarchyTier = HIERARCHY_TIER_MAP[patch.hierarchyLabel];
  } else if (patch.hierarchyTier !== undefined) {
    const matched = (Object.entries(HIERARCHY_TIER_MAP) as Array<[HierarchyLabel, number]>).find(
      ([, tier]) => tier === Math.round(patch.hierarchyTier!)
    );
    if (matched) {
      payload.hierarchyLabel = matched[0];
      payload.hierarchyTier = matched[1];
    }
  }
  if (patch.reportsTo !== undefined) payload.reportsTo = clampStr(patch.reportsTo, 80);
  if (patch.status !== undefined) payload.status = patch.status;
  if (patch.statusNote !== undefined) payload.statusNote = clampStr(patch.statusNote, 160);
  if (patch.photoUrl !== undefined) payload.photoUrl = clampStr(patch.photoUrl, 200000);

  try {
    await updateDoc(doc(db, 'users', uid, 'employees', employeeId), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function fsDeleteEmployee(uid: string, employeeId: string): Promise<void> {
  const path = `users/${uid}/employees/${employeeId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'employees', employeeId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function fsClockIn(uid: string, checkIn: ShiftCheckIn): Promise<void> {
  const id = safeId(checkIn.id, 'CHK');
  const path = `users/${uid}/checkins/${id}`;
  const nowIso = new Date().toISOString();
  try {
    await setDoc(doc(db, 'users', uid, 'checkins', id), {
      id,
      ownerId: uid,
      staffName: clampNonEmpty(checkIn.staffName, 80, 'Staff'),
      date: clampNonEmpty(checkIn.date, 20, getLocalDateString()),
      status: 'Clocked In',
      clockInAt: clampNonEmpty(checkIn.clockInAt, 64, nowIso),
      clockOutAt: '',
      startNote: clampStr(checkIn.startNote, 240),
      occurredAt: clampNonEmpty(checkIn.occurredAt || checkIn.clockInAt, 64, nowIso),
      recordedAt: clampNonEmpty(checkIn.recordedAt || nowIso, 64, nowIso),
      loggedByManager: Boolean(checkIn.loggedByManager),
      managerName: clampStr(checkIn.managerName, 80),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function fsClockOut(
  uid: string,
  checkInId: string,
  clockOutAt: string,
  meta?: { occurredAt?: string; recordedAt?: string; loggedByManager?: boolean; managerName?: string }
): Promise<void> {
  const path = `users/${uid}/checkins/${checkInId}`;
  const ref = doc(db, 'users', uid, 'checkins', checkInId);
  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists()) throw new Error('Shift check-in record not found.');
      const current = snap.data() as ShiftCheckIn;
      if (current.status !== 'Clocked In') throw new Error('Shift is already clocked out.');

      const outIso = clampNonEmpty(clockOutAt, 64, new Date().toISOString());
      if (tsMs(outIso) < tsMs(current.clockInAt)) {
        throw new Error('Clock-out time cannot be earlier than clock-in time.');
      }

      tx.update(ref, {
        status: 'Clocked Out',
        clockOutAt: outIso,
        occurredAt: clampNonEmpty(meta?.occurredAt || outIso, 64, outIso),
        recordedAt: clampNonEmpty(meta?.recordedAt || new Date().toISOString(), 64, outIso),
        loggedByManager: Boolean(meta?.loggedByManager),
        managerName: clampStr(meta?.managerName, 80),
        updatedAt: serverTimestamp(),
      });
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function fsCreateSuite(uid: string, suite: CatSuite): Promise<void> {
  const id = safeId(suite.id, 'S');
  const path = `users/${uid}/suites/${id}`;
  try {
    await setDoc(doc(db, 'users', uid, 'suites', id), {
      id,
      ownerId: uid,
      name: clampNonEmpty(suite.name, 80, 'Cat Suite'),
      status: suite.status,
      guestCat: clampStr(suite.guestCat, 80),
      parentEmail: clampStr(suite.parentEmail, 160),
      careInstructions: clampStr(suite.careInstructions, 360),
      lastCheckAt: clampNonEmpty(suite.lastCheckAt, 64, new Date().toISOString()),
      lastAction: clampNonEmpty(suite.lastAction, 64, 'Suite created'),
      photoUrl: clampStr(suite.photoUrl, 250000),
      aiReport: clampStr(suite.aiReport, 700),
      logs: (suite.logs || []).slice(0, 20),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function fsUpdateSuiteCare(
  uid: string,
  suiteId: string,
  lastCheckAt: string,
  lastAction: SuiteLastAction,
  logs: CatSuite['logs']
): Promise<void> {
  const path = `users/${uid}/suites/${suiteId}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'suites', suiteId), {
      lastCheckAt: clampNonEmpty(lastCheckAt, 64, new Date().toISOString()),
      lastAction,
      logs: logs.slice(0, 20),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function fsUpdateSuiteDetails(
  uid: string,
  suiteId: string,
  patch: Partial<
    Pick<CatSuite, 'status' | 'guestCat' | 'parentEmail' | 'careInstructions' | 'photoUrl'>
  >
): Promise<void> {
  const path = `users/${uid}/suites/${suiteId}`;
  const payload: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };
  if (patch.status !== undefined) payload.status = patch.status;
  if (patch.guestCat !== undefined) payload.guestCat = clampStr(patch.guestCat, 80);
  if (patch.parentEmail !== undefined) payload.parentEmail = clampStr(patch.parentEmail, 160);
  if (patch.careInstructions !== undefined) payload.careInstructions = clampStr(patch.careInstructions, 360);
  if (patch.photoUrl !== undefined) payload.photoUrl = clampStr(patch.photoUrl, 250000);

  try {
    await updateDoc(doc(db, 'users', uid, 'suites', suiteId), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function fsDeleteSuite(uid: string, suiteId: string): Promise<void> {
  const path = `users/${uid}/suites/${suiteId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'suites', suiteId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function fsCreateInventory(uid: string, item: InventoryItem): Promise<void> {
  const id = safeId(item.id, 'SKU');
  const path = `users/${uid}/inventory/${id}`;
  try {
    await setDoc(doc(db, 'users', uid, 'inventory', id), {
      id,
      ownerId: uid,
      name: clampNonEmpty(item.name, 100, 'Pet Product'),
      category: item.category,
      stock: Math.max(0, Math.min(10000, Math.round(item.stock))),
      minThreshold: Math.max(1, Math.min(1000, Math.round(item.minThreshold))),
      photoUrl: clampStr(item.photoUrl, 250000),
      verifiedAt: clampNonEmpty(item.verifiedAt, 64, new Date().toISOString()),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function fsAdjustStock(uid: string, skuId: string, delta: number): Promise<number> {
  const path = `users/${uid}/inventory/${skuId}`;
  const ref = doc(db, 'users', uid, 'inventory', skuId);
  const clampedDelta = Math.max(-500, Math.min(500, Math.round(delta)));
  try {
    return await runTransaction(db, async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists()) throw new Error('Inventory SKU not found.');
      const currentStock = Number((snap.data() as InventoryItem).stock || 0);
      const nextStock = Math.max(0, Math.min(10000, currentStock + clampedDelta));
      tx.update(ref, {
        stock: nextStock,
        updatedAt: serverTimestamp(),
      });
      return nextStock;
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function fsVerifyInventory(uid: string, skuId: string, verifiedAt: string): Promise<void> {
  const path = `users/${uid}/inventory/${skuId}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'inventory', skuId), {
      verifiedAt: clampNonEmpty(verifiedAt, 64, new Date().toISOString()),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function fsUpdateInventoryPhoto(uid: string, skuId: string, photoUrl: string): Promise<void> {
  const path = `users/${uid}/inventory/${skuId}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'inventory', skuId), {
      photoUrl: clampStr(photoUrl, 250000),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function fsSetInventoryThreshold(
  uid: string,
  skuId: string,
  minThreshold: number
): Promise<void> {
  const path = `users/${uid}/inventory/${skuId}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'inventory', skuId), {
      minThreshold: Math.max(1, Math.min(1000, Math.round(minThreshold))),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function fsDeleteInventory(uid: string, skuId: string): Promise<void> {
  const path = `users/${uid}/inventory/${skuId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'inventory', skuId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function fsCreateRosterTask(uid: string, task: RosterTask): Promise<void> {
  const id = safeId(task.id, 'TSK');
  const path = `users/${uid}/roster/${id}`;
  try {
    await setDoc(doc(db, 'users', uid, 'roster', id), {
      id,
      ownerId: uid,
      title: clampNonEmpty(task.title, 140, 'Shift Task'),
      assignedTo: clampNonEmpty(task.assignedTo, 80, 'Staff'),
      date: clampNonEmpty(task.date, 20, getLocalDateString()),
      dueTime: clampNonEmpty(task.dueTime, 16, '18:00'),
      dueIso: clampNonEmpty(task.dueIso, 64, new Date().toISOString()),
      completed: Boolean(task.completed),
      completedAt: task.completedAt ? clampStr(task.completedAt, 64) : null,
      occurredAt: task.occurredAt ? clampStr(task.occurredAt, 64) : null,
      recordedAt: task.recordedAt ? clampStr(task.recordedAt, 64) : null,
      completedBy: clampStr(task.completedBy, 80),
      loggedByManager: Boolean(task.loggedByManager),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function fsToggleRosterTask(
  uid: string,
  taskId: string,
  completed: boolean,
  completedAt: string | null,
  meta?: {
    occurredAt?: string | null;
    recordedAt?: string | null;
    completedBy?: string;
    loggedByManager?: boolean;
  }
): Promise<void> {
  const path = `users/${uid}/roster/${taskId}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'roster', taskId), {
      completed,
      completedAt,
      occurredAt: meta?.occurredAt ?? completedAt,
      recordedAt: meta?.recordedAt ?? (completed ? new Date().toISOString() : null),
      completedBy: clampStr(meta?.completedBy, 80),
      loggedByManager: Boolean(meta?.loggedByManager),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function fsCreateHandover(uid: string, entry: HandoverEntry): Promise<void> {
  const id = safeId(entry.id, 'HO');
  const path = `users/${uid}/handovers/${id}`;
  try {
    await setDoc(doc(db, 'users', uid, 'handovers', id), {
      id,
      ownerId: uid,
      staff: clampNonEmpty(entry.staff, 80, 'Staff'),
      notes: clampNonEmpty(entry.notes, 600, 'Shift handover'),
      timestamp: clampNonEmpty(entry.timestamp, 64, new Date().toISOString()),
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function fsCreateCustomer(
  uid: string,
  customer: CustomerProfile,
  initialPet?: PetProfile | null
): Promise<void> {
  const id = safeId(customer.id, 'PAW');
  const path = `users/${uid}/customers/${id}`;
  try {
    const batch = writeBatch(db);
    const nowTs = serverTimestamp();
    batch.set(doc(db, 'users', uid, 'customers', id), {
      id,
      ownerId: uid,
      name: clampNonEmpty(customer.name, 80, 'Customer'),
      phone: clampStr(customer.phone, 32),
      email: clampStr(customer.email, 160),
      visitCount: Math.max(0, Math.min(10000, Math.round(Number(customer.visitCount ?? 0)))),
      lastVisitAt: clampStr(customer.lastVisitAt, 64),
      emergencyVetName: clampStr(customer.emergencyVetName, 120),
      emergencyVetPhone: clampStr(customer.emergencyVetPhone, 32),
      notes: clampStr(customer.notes, 400),
      createdAt: nowTs,
      updatedAt: nowTs,
    });
    if (initialPet) {
      const petId = safeId(initialPet.id, 'PET');
      batch.set(doc(db, 'users', uid, 'pets', petId), {
        id: petId,
        ownerId: uid,
        customerId: id,
        petType: initialPet.petType === 'Cat' ? 'Cat' : 'Dog',
        name: clampNonEmpty(initialPet.name, 80, 'Pet'),
        breed: clampNonEmpty(initialPet.breed, 80, 'Mixed Breed'),
        ageLabel: clampStr(initialPet.ageLabel, 40),
        weightKg: clampStr(initialPet.weightKg, 20),
        behaviour: clampStr(initialPet.behaviour, 240),
        medicalCondition: clampStr(initialPet.medicalCondition, 300),
        vaccinationName: clampStr(initialPet.vaccinationName, 100),
        vaccinationDueDate: /^\d{4}-\d{2}-\d{2}$/.test(initialPet.vaccinationDueDate || '')
          ? initialPet.vaccinationDueDate
          : '',
        photoUrl: clampStr(initialPet.photoUrl, 250000),
        createdAt: nowTs,
        updatedAt: nowTs,
      });
    }
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function fsUpdateCustomer(
  uid: string,
  customerId: string,
  patch: Partial<Omit<CustomerProfile, 'id' | 'ownerId'>>
): Promise<void> {
  const path = `users/${uid}/customers/${customerId}`;
  const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (patch.name !== undefined) payload.name = clampNonEmpty(patch.name, 80, 'Customer');
  if (patch.phone !== undefined) payload.phone = clampStr(patch.phone, 32);
  if (patch.email !== undefined) payload.email = clampStr(patch.email, 160);
  if (patch.visitCount !== undefined) {
    payload.visitCount = Math.max(0, Math.min(10000, Math.round(Number(patch.visitCount))));
  }
  if (patch.lastVisitAt !== undefined) payload.lastVisitAt = clampStr(patch.lastVisitAt, 64);
  if (patch.emergencyVetName !== undefined) {
    payload.emergencyVetName = clampStr(patch.emergencyVetName, 120);
  }
  if (patch.emergencyVetPhone !== undefined) {
    payload.emergencyVetPhone = clampStr(patch.emergencyVetPhone, 32);
  }
  if (patch.notes !== undefined) payload.notes = clampStr(patch.notes, 400);

  try {
    await updateDoc(doc(db, 'users', uid, 'customers', customerId), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function fsIncrementCustomerVisit(
  uid: string,
  customerId: string,
  visitIso: string
): Promise<number> {
  const path = `users/${uid}/customers/${customerId}`;
  const ref = doc(db, 'users', uid, 'customers', customerId);
  try {
    return await runTransaction(db, async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists()) throw new Error('Customer record not found.');
      const current = snap.data() as CustomerProfile;
      const nextCount = Math.min(10000, Number(current.visitCount || 0) + 1);
      tx.update(ref, {
        visitCount: nextCount,
        lastVisitAt: clampNonEmpty(visitIso, 64, new Date().toISOString()),
        updatedAt: serverTimestamp(),
      });
      return nextCount;
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function fsDeleteCustomerAndPets(
  uid: string,
  customerId: string,
  linkedPetIds: string[]
): Promise<void> {
  const path = `users/${uid}/customers/${customerId}`;
  try {
    const batch = writeBatch(db);
    for (const petId of linkedPetIds) {
      batch.delete(doc(db, 'users', uid, 'pets', petId));
    }
    batch.delete(doc(db, 'users', uid, 'customers', customerId));
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function fsCreatePet(uid: string, pet: PetProfile): Promise<void> {
  const id = safeId(pet.id, 'PET');
  const path = `users/${uid}/pets/${id}`;
  try {
    await setDoc(doc(db, 'users', uid, 'pets', id), {
      id,
      ownerId: uid,
      customerId: safeId(pet.customerId, 'PAW'),
      petType: pet.petType === 'Cat' ? 'Cat' : 'Dog',
      name: clampNonEmpty(pet.name, 80, 'Pet'),
      breed: clampNonEmpty(pet.breed, 80, 'Mixed Breed'),
      ageLabel: clampStr(pet.ageLabel, 40),
      weightKg: clampStr(pet.weightKg, 20),
      behaviour: clampStr(pet.behaviour, 240),
      medicalCondition: clampStr(pet.medicalCondition, 300),
      vaccinationName: clampStr(pet.vaccinationName, 100),
      vaccinationDueDate: /^\d{4}-\d{2}-\d{2}$/.test(pet.vaccinationDueDate || '')
        ? pet.vaccinationDueDate
        : '',
      photoUrl: clampStr(pet.photoUrl, 250000),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function fsUpdatePet(
  uid: string,
  petId: string,
  patch: Partial<Omit<PetProfile, 'id' | 'ownerId' | 'customerId'>>
): Promise<void> {
  const path = `users/${uid}/pets/${petId}`;
  const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (patch.petType !== undefined) payload.petType = patch.petType === 'Cat' ? 'Cat' : 'Dog';
  if (patch.name !== undefined) payload.name = clampNonEmpty(patch.name, 80, 'Pet');
  if (patch.breed !== undefined) payload.breed = clampNonEmpty(patch.breed, 80, 'Mixed Breed');
  if (patch.ageLabel !== undefined) payload.ageLabel = clampStr(patch.ageLabel, 40);
  if (patch.weightKg !== undefined) payload.weightKg = clampStr(patch.weightKg, 20);
  if (patch.behaviour !== undefined) payload.behaviour = clampStr(patch.behaviour, 240);
  if (patch.medicalCondition !== undefined) {
    payload.medicalCondition = clampStr(patch.medicalCondition, 300);
  }
  if (patch.vaccinationName !== undefined) {
    payload.vaccinationName = clampStr(patch.vaccinationName, 100);
  }
  if (patch.vaccinationDueDate !== undefined) {
    payload.vaccinationDueDate = /^\d{4}-\d{2}-\d{2}$/.test(patch.vaccinationDueDate)
      ? patch.vaccinationDueDate
      : '';
  }
  if (patch.photoUrl !== undefined) payload.photoUrl = clampStr(patch.photoUrl, 250000);

  try {
    await updateDoc(doc(db, 'users', uid, 'pets', petId), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function fsDeletePet(uid: string, petId: string): Promise<void> {
  const path = `users/${uid}/pets/${petId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'pets', petId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}
