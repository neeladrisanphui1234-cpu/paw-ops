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
  ChatMessage,
  ClientTicket,
  EmployeeCard,
  HandoverEntry,
  HierarchyLabel,
  InventoryItem,
  PawOpsState,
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

      for (const tkt of (seed.clientTickets || []).slice(0, 40)) {
        const id = safeId(tkt.id, 'TKT');
        tx.set(doc(db, 'users', uid, 'clientTickets', id), {
          id,
          ownerId: uid,
          suiteId: clampStr(tkt.suiteId, 64),
          suiteName: clampNonEmpty(tkt.suiteName, 80, 'Boarding Suite'),
          guestCat: clampStr(tkt.guestCat, 80),
          clientEmail: clampStr(tkt.clientEmail, 160),
          inquiry: clampNonEmpty(tkt.inquiry, 1200, 'Status check'),
          draftReply: clampNonEmpty(tkt.draftReply, 2400, 'Thank you for checking in.'),
          status: tkt.status,
          escalationReason: clampStr(tkt.escalationReason, 400),
          escalationProbability: Math.max(0, Math.min(1, Number(tkt.escalationProbability || 0))),
          timestamp: clampNonEmpty(tkt.createdAt, 64, new Date().toISOString()),
          resolvedAt: tkt.resolvedAt ? clampStr(tkt.resolvedAt, 64) : null,
          handledBy: clampStr(tkt.handledBy, 80),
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
    onClientTickets: (items: ClientTicket[]) => void;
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
  watchCol<ClientTicket>(
    'clientTickets',
    callbacks.onClientTickets,
    (a, b) => tsMs(b.createdAt) - tsMs(a.createdAt),
    (raw) => ({
      id: String(raw.id || ''),
      suiteId: String(raw.suiteId || ''),
      suiteName: String(raw.suiteName || ''),
      guestCat: String(raw.guestCat || ''),
      clientEmail: String(raw.clientEmail || ''),
      inquiry: String(raw.inquiry || ''),
      draftReply: String(raw.draftReply || ''),
      status: raw.status as ClientTicket['status'],
      escalationReason: String(raw.escalationReason || ''),
      escalationProbability: Number(raw.escalationProbability || 0),
      createdAt: String(raw.timestamp || new Date().toISOString()),
      resolvedAt: raw.resolvedAt ? String(raw.resolvedAt) : null,
      handledBy: String(raw.handledBy || ''),
    })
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
    Pick<CatSuite, 'status' | 'guestCat' | 'parentEmail' | 'careInstructions' | 'photoUrl' | 'aiReport'>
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
  if (patch.aiReport !== undefined) payload.aiReport = clampStr(patch.aiReport, 700);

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

export async function fsCreateClientTicket(uid: string, ticket: ClientTicket): Promise<void> {
  const id = safeId(ticket.id, 'TKT');
  const path = `users/${uid}/clientTickets/${id}`;
  try {
    await setDoc(doc(db, 'users', uid, 'clientTickets', id), {
      id,
      ownerId: uid,
      suiteId: clampStr(ticket.suiteId, 64),
      suiteName: clampNonEmpty(ticket.suiteName, 80, 'Boarding Suite'),
      guestCat: clampStr(ticket.guestCat, 80),
      clientEmail: clampStr(ticket.clientEmail, 160),
      inquiry: clampNonEmpty(ticket.inquiry, 1200, 'Client message'),
      draftReply: clampNonEmpty(ticket.draftReply, 2400, 'Reply drafted.'),
      status: ticket.status,
      escalationReason: clampStr(ticket.escalationReason, 400),
      escalationProbability: Math.max(0, Math.min(1, Number(ticket.escalationProbability || 0))),
      timestamp: clampNonEmpty(ticket.createdAt, 64, new Date().toISOString()),
      resolvedAt: ticket.resolvedAt ? clampStr(ticket.resolvedAt, 64) : null,
      handledBy: clampStr(ticket.handledBy, 80),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function fsResolveClientTicket(
  uid: string,
  ticketId: string,
  handledBy: string,
  draftReply?: string
): Promise<void> {
  const path = `users/${uid}/clientTickets/${ticketId}`;
  const ref = doc(db, 'users', uid, 'clientTickets', ticketId);
  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists()) throw new Error('Client ticket not found.');
      const existing = snap.data() as ClientTicket;
      if (existing.status === 'Resolved') throw new Error('Client ticket is already resolved.');

      const payload: Record<string, unknown> = {
        status: 'Resolved',
        resolvedAt: new Date().toISOString(),
        handledBy: clampStr(handledBy, 80),
        updatedAt: serverTimestamp(),
      };
      if (draftReply && draftReply.trim() && existing.status === 'Human Action Required') {
        payload.draftReply = clampNonEmpty(draftReply, 2400, 'Resolved');
      }
      tx.update(ref, payload);
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export function subscribeChatMessages(
  uid: string,
  onMessages: (messages: ChatMessage[]) => void,
  onError: (err: Error) => void
): () => void {
  const path = `users/${uid}/chatMessages`;
  const q = query(
    collection(db, 'users', uid, 'chatMessages'),
    where('ownerId', '==', uid),
    limit(500)
  );
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => {
          const raw = d.data() as {
            id: string;
            role: 'user' | 'model';
            text: string;
            createdAt?: { toDate?: () => Date } | null;
          };
          const ms = raw.createdAt?.toDate ? raw.createdAt.toDate().getTime() : Date.now();
          const ts = new Date(ms).toISOString();
          return {
            id: raw.id || d.id,
            role: raw.role,
            text: raw.text,
            timestamp: ts,
            _ms: ms,
          };
        })
        .sort((a, b) => (a._ms !== b._ms ? a._ms - b._ms : a.id.localeCompare(b.id)))
        .map(({ _ms: _ignored, ...msg }) => msg satisfies ChatMessage);
      onMessages(list);
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export async function fsAddChatMessage(
  uid: string,
  msg: { id: string; role: 'user' | 'model'; text: string }
): Promise<void> {
  const id = safeId(msg.id, 'MSG');
  const path = `users/${uid}/chatMessages/${id}`;
  try {
    await setDoc(doc(db, 'users', uid, 'chatMessages', id), {
      id,
      ownerId: uid,
      role: msg.role,
      text: clampNonEmpty(msg.text, 4000, '...'),
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function fsClearChatMessages(uid: string, messageIds: string[]): Promise<void> {
  const path = `users/${uid}/chatMessages`;
  try {
    for (let i = 0; i < messageIds.length; i += 450) {
      const batch = writeBatch(db);
      for (const id of messageIds.slice(i, i + 450)) {
        batch.delete(doc(db, 'users', uid, 'chatMessages', id));
      }
      await batch.commit();
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}
