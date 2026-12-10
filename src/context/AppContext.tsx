import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  auth,
  clearCachedWorkspaceToken,
  getCachedWorkspaceToken,
  signInWithGoogle,
  signOutUser,
} from '../firebase';
import {
  bootstrapClientsIfNeeded,
  bootstrapWorkspaceIfNeeded,
  fsAddActivity,
  fsAdjustStock,
  fsClockIn,
  fsClockOut,
  fsCreateCustomer,
  fsCreateEmployee,
  fsCreateHandover,
  fsCreateInventory,
  fsCreatePet,
  fsCreateRosterTask,
  fsCreateSuite,
  fsDeleteCustomerAndPets,
  fsDeleteEmployee,
  fsDeleteInventory,
  fsDeletePet,
  fsDeleteSuite,
  fsIncrementCustomerVisit,
  fsSetInventoryThreshold,
  fsToggleRosterTask,
  fsUpdateCustomer,
  fsUpdateEmployee,
  fsUpdateInventoryPhoto,
  fsUpdatePet,
  fsUpdateSuiteCare,
  fsUpdateSuiteDetails,
  fsVerifyInventory,
  subscribeWorkspace,
  upsertUserProfile,
} from '../services/firestoreSync';
import type {
  BackdatePreset,
  CareAction,
  CatSuite,
  CustomerProfile,
  EmployeeCard,
  EmployeeStatus,
  HierarchyLabel,
  InventoryCategory,
  PawOpsState,
  PetProfile,
  PetType,
  ShiftCheckIn,
  SuiteStatus,
} from '../types';
import { getLocalDateString, getTaskStatus } from '../utils/timeUtils';
import { getLoyaltyTier, getVaccinationStatus } from '../utils/petCardUtils';

export interface ToastMessage {
  id: string;
  message: string;
  type: 'success' | 'info' | 'error';
}

export interface EmployeePayload {
  name: string;
  roleTitle: string;
  hierarchyTier: number;
  hierarchyLabel: HierarchyLabel;
  reportsTo: string;
  status: EmployeeStatus;
  statusNote: string;
  photoUrl: string;
}

export interface CustomerPayload {
  name: string;
  phone: string;
  email: string;
  visitCount?: number;
  emergencyVetName: string;
  emergencyVetPhone: string;
  notes: string;
}

export interface PetPayload {
  customerId: string;
  petType: PetType;
  name: string;
  breed: string;
  ageLabel: string;
  weightKg: string;
  behaviour: string;
  medicalCondition: string;
  vaccinationName: string;
  vaccinationDueDate: string;
  photoUrl: string;
}

interface AppContextValue {
  data: PawOpsState | null;
  loading: boolean;
  firebaseUser: User | null;
  authReady: boolean;
  cloudSynced: boolean;
  workspaceToken: string | null;
  invalidateWorkspaceToken: () => void;
  signInWithGoogleAccount: () => Promise<string | null>;
  signOutAccount: () => Promise<void>;
  metrics: {
    activeSuites: number;
    totalSuites: number;
    lowStockCount: number;
    overdueTasks: number;
    staffOnDuty: number;
    vaxAlertCount: number;
  };
  darkMode: boolean;
  setDarkMode: React.Dispatch<React.SetStateAction<boolean>>;
  staffName: string;
  setStaffName: (name: string) => void;
  staffOptions: string[];
  isAdmin: boolean;
  adminToken: string | null;
  unlockAdmin: (pin: string) => Promise<{ ok: boolean; error?: string }>;
  lockAdmin: () => Promise<void>;
  changeAdminPin: (newPin: string) => Promise<{ ok: boolean; error?: string }>;
  // Manager Proxy Logging & Backdated Time Controls
  proxyStaff: string;
  setProxyStaff: (name: string) => void;
  backdatePreset: BackdatePreset;
  setBackdatePreset: (preset: BackdatePreset) => void;
  customEventDate: string;
  setCustomEventDate: (yyyyMmDd: string) => void;
  customEventTime: string;
  setCustomEventTime: (hhmm: string) => void;
  getEffectiveEventMeta: (overrideStaff?: string) => {
    actorStaff: string;
    occurredAt: string;
    recordedAt: string;
    loggedByManager: boolean;
    managerName: string;
  };
  toasts: ToastMessage[];
  addToast: (message: string, type?: ToastMessage['type']) => void;
  dismissToast: (id: string) => void;
  logSuiteCare: (suiteId: string, action: CareAction) => Promise<void>;
  updateSuiteDetails: (
    suiteId: string,
    patch: Partial<
      Pick<CatSuite, 'status' | 'guestCat' | 'parentEmail' | 'careInstructions' | 'photoUrl'>
    >
  ) => Promise<void>;
  addSuite: (suite: {
    name: string;
    careInstructions: string;
    status?: SuiteStatus;
    guestCat?: string;
    parentEmail?: string;
  }) => Promise<boolean>;
  deleteSuite: (suiteId: string) => Promise<void>;
  adjustStock: (skuId: string, delta: number) => Promise<void>;
  verifyInventoryItem: (skuId: string) => Promise<void>;
  addInventoryItem: (item: {
    name: string;
    category: InventoryCategory;
    stock: number;
    minThreshold: number;
    photoUrl: string;
  }) => Promise<boolean>;
  updateInventoryPhoto: (skuId: string, photoUrl: string) => Promise<void>;
  updateInventoryThreshold: (skuId: string, minThreshold: number) => Promise<void>;
  deleteInventoryItem: (skuId: string) => Promise<void>;
  toggleTaskDone: (taskId: string) => Promise<void>;
  addRosterTask: (task: { title: string; assignedTo: string; dueTime: string; date?: string }) => Promise<boolean>;
  logHandover: (notes: string) => Promise<void>;
  addEmployee: (employee: EmployeePayload) => Promise<boolean>;
  updateEmployee: (employeeId: string, patch: Partial<EmployeePayload>) => Promise<boolean>;
  deleteEmployee: (employeeId: string) => Promise<void>;
  clockInShift: (startNote: string, targetStaffName?: string) => Promise<boolean>;
  clockOutShift: (checkInId: string) => Promise<boolean>;
  addCustomer: (
    customer: CustomerPayload,
    initialPet?: Omit<PetPayload, 'customerId'> | null
  ) => Promise<CustomerProfile | null>;
  updateCustomer: (customerId: string, patch: Partial<CustomerPayload>) => Promise<boolean>;
  deleteCustomer: (customerId: string) => Promise<void>;
  incrementCustomerVisit: (customerId: string) => Promise<boolean>;
  addPet: (pet: PetPayload) => Promise<PetProfile | null>;
  updatePet: (petId: string, patch: Partial<Omit<PetPayload, 'customerId'>>) => Promise<boolean>;
  deletePet: (petId: string) => Promise<void>;
}

const AppContext = createContext<AppContextValue | null>(null);
const FALLBACK_STAFF_OPTIONS = ['Meera Nair', 'Aarav Menon', 'Priya Sharma', 'Rohan Kapoor'];

function shortUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID().replace(/-/g, '').slice(0, 10);
  }
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`.slice(0, 10);
}

function computeNextCustomerId(customers: CustomerProfile[]): string {
  let maxNum = 1000;
  for (const c of customers) {
    const match = /^PAW-(\d+)$/i.exec(String(c.id || '').trim());
    if (match) {
      const num = Number(match[1]);
      if (Number.isFinite(num) && num > maxNum) maxNum = num;
    }
  }
  return `PAW-${maxNum + 1}`;
}

function matchesStaffName(employeeName: string, staffName: string): boolean {
  const emp = employeeName.trim().toLowerCase();
  const staff = staffName.trim().toLowerCase();
  if (!emp || !staff) return false;
  return emp === staff || emp.split(' ')[0] === staff.split(' ')[0];
}

function computeOccurredIso(
  preset: BackdatePreset,
  customDate: string,
  customHhmm: string,
  now = new Date()
): string {
  if (preset === 'now') return now.toISOString();
  if (preset === '15m') return new Date(now.getTime() - 15 * 60 * 1000).toISOString();
  if (preset === '30m') return new Date(now.getTime() - 30 * 60 * 1000).toISOString();
  if (preset === '1h') return new Date(now.getTime() - 60 * 60 * 1000).toISOString();
  if (preset === '2h') return new Date(now.getTime() - 2 * 60 * 60 * 1000).toISOString();
  if (preset === 'custom' && /^\d{2}:\d{2}$/.test(customHhmm)) {
    const [hh, mm] = customHhmm.split(':').map(Number);
    const dateMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(customDate.trim());
    let target: Date;
    if (dateMatch) {
      target = new Date(
        Number(dateMatch[1]),
        Number(dateMatch[2]) - 1,
        Number(dateMatch[3]),
        hh,
        mm,
        0,
        0
      );
      if (Number.isNaN(target.getTime())) {
        return now.toISOString();
      }
      if (target.getTime() > now.getTime() + 5 * 60 * 1000) {
        return now.toISOString();
      }
    } else {
      target = new Date(now);
      target.setHours(hh, mm, 0, 0);
      if (target.getTime() > now.getTime() + 5 * 60 * 1000) {
        target.setDate(target.getDate() - 1);
      }
    }
    const thirtyDaysMs = 30 * 24 * 60 * 60 * 1000;
    if (target.getTime() < now.getTime() - thirtyDaysMs) {
      return new Date(now.getTime() - thirtyDaysMs).toISOString();
    }
    return target.toISOString();
  }
  return now.toISOString();
}

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [data, setData] = useState<PawOpsState | null>(null);
  const [loading, setLoading] = useState(true);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [adminToken, setAdminToken] = useState<string | null>(null);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [cloudSynced, setCloudSynced] = useState(false);
  const [workspaceToken, setWorkspaceToken] = useState<string | null>(() => getCachedWorkspaceToken());
  const [fatalError, setFatalError] = useState<Error | null>(null);

  const serverSeedRef = useRef<PawOpsState | null>(null);
  const dataRef = useRef<PawOpsState | null>(null);
  dataRef.current = data;

  const [darkMode, setDarkMode] = useState<boolean>(() => {
    const saved = localStorage.getItem('pawops_theme');
    if (saved === 'dark') return true;
    if (saved === 'light') return false;
    return window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false;
  });

  const [staffName, setStaffNameState] = useState<string>(() => {
    return localStorage.getItem('pawops_staff_name') || 'Meera Nair';
  });

  // Manager Proxy Logging & Backdated Timestamp state
  const [proxyStaff, setProxyStaff] = useState<string>(() => {
    return localStorage.getItem('pawops_staff_name') || 'Meera Nair';
  });
  const [backdatePreset, setBackdatePreset] = useState<BackdatePreset>('now');
  const [customEventDate, setCustomEventDate] = useState<string>(() => getLocalDateString());
  const [customEventTime, setCustomEventTime] = useState<string>(() => {
    const now = new Date();
    return `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  });

  if (fatalError) {
    throw fatalError;
  }

  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) root.classList.add('dark');
    else root.classList.remove('dark');
    localStorage.setItem('pawops_theme', darkMode ? 'dark' : 'light');
  }, [darkMode]);

  const setStaffName = useCallback((name: string) => {
    setStaffNameState(name);
    localStorage.setItem('pawops_staff_name', name);
  }, []);

  const addToast = useCallback((message: string, type: ToastMessage['type'] = 'success') => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev.slice(-3), { id, message, type }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3600);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const authHeaders = useCallback(
    (includeJson = true): HeadersInit => {
      const headers: Record<string, string> = {};
      if (includeJson) headers['Content-Type'] = 'application/json';
      if (adminToken) headers.Authorization = `Bearer ${adminToken}`;
      return headers;
    },
    [adminToken]
  );

  const commitState = useCallback((next: PawOpsState) => {
    setData(next);
    try {
      localStorage.setItem('pawops_cache', JSON.stringify(next));
    } catch {
      // Ignore storage quota overflow on image data URLs
    }
  }, []);

  const getEffectiveEventMeta = useCallback(
    (overrideStaff?: string) => {
      const now = new Date();
      const recordedAt = now.toISOString();
      const adminActive = Boolean(adminToken);

      const actorStaff =
        overrideStaff ||
        (adminActive && proxyStaff.trim() ? proxyStaff.trim() : staffName);

      const occurredAt = adminActive
        ? computeOccurredIso(backdatePreset, customEventDate, customEventTime, now)
        : recordedAt;

      const isProxiedOrBackdated =
        adminActive &&
        (actorStaff.toLowerCase() !== staffName.toLowerCase() || backdatePreset !== 'now');

      return {
        actorStaff,
        occurredAt,
        recordedAt,
        loggedByManager: isProxiedOrBackdated,
        managerName: isProxiedOrBackdated ? staffName : '',
      };
    },
    [adminToken, proxyStaff, staffName, backdatePreset, customEventDate, customEventTime]
  );

  const fetchServerState = useCallback(async (): Promise<PawOpsState | null> => {
    try {
      const res = await fetch('/api/state');
      if (!res.ok) throw new Error('Unable to load operations state');
      const json = (await res.json()) as PawOpsState;
      const normalized: PawOpsState = {
        suites: json.suites || [],
        inventory: json.inventory || [],
        roster: json.roster || [],
        handovers: json.handovers || [],
        activity: json.activity || [],
        employees: json.employees || [],
        checkins: json.checkins || [],
        customers: json.customers || [],
        pets: json.pets || [],
      };
      serverSeedRef.current = normalized;
      return normalized;
    } catch {
      return null;
    }
  }, []);

  useEffect(() => {
    let active = true;
    async function loadInitial() {
      const serverData = await fetchServerState();
      if (!active) return;
      if (serverData) {
        setData((prev) => prev ?? serverData);
        try {
          localStorage.setItem('pawops_cache', JSON.stringify(serverData));
        } catch {
          // ignore
        }
      } else {
        const cached = localStorage.getItem('pawops_cache');
        if (cached) {
          try {
            const parsed = JSON.parse(cached) as Partial<PawOpsState>;
            setData({
              suites: parsed.suites || [],
              inventory: parsed.inventory || [],
              roster: parsed.roster || [],
              handovers: parsed.handovers || [],
              activity: parsed.activity || [],
              employees: parsed.employees || [],
              checkins: parsed.checkins || [],
              customers: parsed.customers || [],
              pets: parsed.pets || [],
            });
            addToast('Working from cached shift state', 'info');
          } catch {
            addToast('Could not connect to PawOps server', 'error');
          }
        }
      }
      setLoading(false);
    }
    void loadInitial();
    return () => {
      active = false;
    };
  }, [fetchServerState, addToast]);

  // Firebase Auth listener & Cloud Firestore real-time workspace sync
  useEffect(() => {
    let unsubWorkspace: (() => void) | null = null;

    const unsubAuth = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      setAuthReady(true);

      if (unsubWorkspace) {
        unsubWorkspace();
        unsubWorkspace = null;
      }

      if (!user) {
        clearCachedWorkspaceToken();
        setWorkspaceToken(null);
        setCloudSynced(false);
        const serverData = await fetchServerState();
        if (serverData) commitState(serverData);
        return;
      }

      setWorkspaceToken(getCachedWorkspaceToken());

      if (!user.emailVerified) {
        setCloudSynced(false);
        addToast('Please use a verified Google account to sync cloud data.', 'error');
        return;
      }

      try {
        await upsertUserProfile(user);
        const seed = serverSeedRef.current || (await fetchServerState()) || {
          suites: [],
          inventory: [],
          roster: [],
          handovers: [],
          activity: [],
          employees: [],
          checkins: [],
          customers: [],
          pets: [],
        };
        await bootstrapWorkspaceIfNeeded(user.uid, seed);
        await bootstrapClientsIfNeeded(user.uid, seed);

        const initialBase: PawOpsState = dataRef.current || seed;
        setData(initialBase);

        unsubWorkspace = subscribeWorkspace(user.uid, {
          onEmployees: (employees) =>
            setData((prev) => (prev ? { ...prev, employees } : { ...initialBase, employees })),
          onCheckIns: (checkins) =>
            setData((prev) => (prev ? { ...prev, checkins } : { ...initialBase, checkins })),
          onSuites: (suites) =>
            setData((prev) => (prev ? { ...prev, suites } : { ...initialBase, suites })),
          onInventory: (inventory) =>
            setData((prev) => (prev ? { ...prev, inventory } : { ...initialBase, inventory })),
          onRoster: (roster) =>
            setData((prev) => (prev ? { ...prev, roster } : { ...initialBase, roster })),
          onHandovers: (handovers) =>
            setData((prev) => (prev ? { ...prev, handovers } : { ...initialBase, handovers })),
          onActivity: (activity) =>
            setData((prev) => (prev ? { ...prev, activity } : { ...initialBase, activity })),
          onCustomers: (customers) =>
            setData((prev) => (prev ? { ...prev, customers } : { ...initialBase, customers })),
          onPets: (pets) =>
            setData((prev) => (prev ? { ...prev, pets } : { ...initialBase, pets })),
          onError: (err) => setFatalError(err),
        });

        setCloudSynced(true);
        setLoading(false);
      } catch (err) {
        setFatalError(err instanceof Error ? err : new Error(String(err)));
      }
    });

    return () => {
      unsubAuth();
      if (unsubWorkspace) unsubWorkspace();
    };
  }, [fetchServerState, commitState, addToast]);

  const useCloud = Boolean(firebaseUser && firebaseUser.emailVerified && cloudSynced);
  const uid = firebaseUser?.uid || '';

  const signInWithGoogleAccount = useCallback(async (): Promise<string | null> => {
    try {
      const { user, accessToken } = await signInWithGoogle();
      setWorkspaceToken(accessToken);
      addToast(
        accessToken
          ? `Signed in as ${user.displayName || user.email} · Drive & Calendar ready`
          : `Signed in as ${user.displayName || user.email} · Cloud sync active`
      );
      return accessToken;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Google sign-in cancelled.';
      if (!msg.includes('popup-closed-by-user')) {
        addToast('Could not sign in with Google. Please allow popups and try again.', 'error');
      }
      return null;
    }
  }, [addToast]);

  const invalidateWorkspaceToken = useCallback(() => {
    clearCachedWorkspaceToken();
    setWorkspaceToken(null);
  }, []);

  const signOutAccount = useCallback(async () => {
    try {
      await signOutUser();
      setWorkspaceToken(null);
      setCloudSynced(false);
      addToast('Signed out · Switched to local preview mode', 'info');
    } catch {
      addToast('Could not sign out cleanly.', 'error');
    }
  }, [addToast]);

  // --- ADMIN AUTH ---
  const unlockAdmin = useCallback(
    async (pin: string) => {
      try {
        const res = await fetch('/api/admin/verify', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ pin }),
        });
        const json = (await res.json()) as { token?: string; error?: string };
        if (!res.ok || !json.token) {
          return { ok: false, error: json.error || 'Incorrect PIN.' };
        }
        setAdminToken(json.token);
        setProxyStaff(staffName);
        setBackdatePreset('now');
        addToast('Manager / Admin Mode unlocked');
        return { ok: true };
      } catch {
        return { ok: false, error: 'Unable to reach server to verify PIN.' };
      }
    },
    [addToast, staffName]
  );

  const lockAdmin = useCallback(async () => {
    if (adminToken) {
      fetch('/api/admin/logout', { method: 'POST', headers: authHeaders(false) }).catch(() => {});
    }
    setAdminToken(null);
    setBackdatePreset('now');
    addToast('Switched to Staff Mode', 'info');
  }, [adminToken, authHeaders, addToast]);

  const changeAdminPin = useCallback(
    async (newPin: string) => {
      try {
        const res = await fetch('/api/admin/pin', {
          method: 'POST',
          headers: authHeaders(true),
          body: JSON.stringify({ newPin }),
        });
        const json = (await res.json()) as { ok?: boolean; token?: string; error?: string };
        if (!res.ok) return { ok: false, error: json.error || 'Could not update PIN.' };
        if (json.token) {
          setAdminToken(json.token);
        }
        addToast('Manager PIN updated');
        return { ok: true };
      } catch {
        return { ok: false, error: 'Network error updating PIN.' };
      }
    },
    [authHeaders, addToast]
  );

  // --- SUITE ACTIONS ---
  const logSuiteCare = useCallback(
    async (suiteId: string, action: CareAction) => {
      const meta = getEffectiveEventMeta();
      const targetSuite = dataRef.current?.suites.find((s) => s.id === suiteId);
      const nextLogs = [
        {
          id: `LOG-${shortUuid()}`,
          action,
          staff: meta.actorStaff,
          timestamp: meta.occurredAt,
          occurredAt: meta.occurredAt,
          recordedAt: meta.recordedAt,
          loggedByManager: meta.loggedByManager,
          managerName: meta.managerName,
        },
        ...(targetSuite?.logs || []),
      ].slice(0, 20);

      setData((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          suites: prev.suites.map((s) =>
            s.id === suiteId
              ? { ...s, lastCheckAt: meta.occurredAt, lastAction: action, logs: nextLogs }
              : s
          ),
        };
      });
      addToast(
        meta.loggedByManager
          ? `Logged "${action}" for ${meta.actorStaff} (Manager Proxy)`
          : `Logged "${action}"`
      );

      if (useCloud && uid) {
        try {
          await fsUpdateSuiteCare(uid, suiteId, meta.occurredAt, action, nextLogs);
          await fsAddActivity(uid, {
            type: 'suite',
            message: `${targetSuite?.name || suiteId}: ${action}${
              meta.loggedByManager ? ' (Logged by Manager)' : ''
            }`,
            staff: meta.actorStaff,
          });
        } catch (err) {
          setFatalError(err instanceof Error ? err : new Error(String(err)));
        }
        return;
      }

      try {
        const res = await fetch(`/api/suites/${encodeURIComponent(suiteId)}/care`, {
          method: 'POST',
          headers: authHeaders(true),
          body: JSON.stringify({
            action,
            staff: meta.actorStaff,
            occurredAt: meta.occurredAt,
            loggedByManager: meta.loggedByManager,
            managerName: meta.managerName,
          }),
        });
        const json = (await res.json()) as { state?: PawOpsState; error?: string };
        if (!res.ok || !json.state) throw new Error(json.error || 'Failed to log care');
        commitState(json.state);
      } catch (err) {
        addToast(err instanceof Error ? err.message : 'Failed to sync suite care', 'error');
      }
    },
    [getEffectiveEventMeta, useCloud, uid, authHeaders, addToast, commitState]
  );

  const updateSuiteDetails = useCallback(
    async (
      suiteId: string,
      patch: Partial<
        Pick<CatSuite, 'status' | 'guestCat' | 'parentEmail' | 'careInstructions' | 'photoUrl'>
      >
    ) => {
      const targetSuite = dataRef.current?.suites.find((s) => s.id === suiteId);
      setData((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          suites: prev.suites.map((s) => (s.id === suiteId ? { ...s, ...patch } : s)),
        };
      });

      if (useCloud && uid) {
        try {
          await fsUpdateSuiteDetails(uid, suiteId, patch);
          await fsAddActivity(uid, {
            type: 'suite',
            message: `Updated ${targetSuite?.name || suiteId} (${patch.status || targetSuite?.status || 'Occupied'})`,
            staff: staffName,
          });
        } catch (err) {
          setFatalError(err instanceof Error ? err : new Error(String(err)));
        }
        return;
      }

      try {
        const res = await fetch(`/api/suites/${encodeURIComponent(suiteId)}`, {
          method: 'PATCH',
          headers: authHeaders(true),
          body: JSON.stringify({ ...patch, staff: staffName }),
        });
        const json = (await res.json()) as { state?: PawOpsState; error?: string };
        if (!res.ok || !json.state) throw new Error(json.error || 'Failed to update suite');
        commitState(json.state);
      } catch (err) {
        addToast(err instanceof Error ? err.message : 'Failed to save suite changes', 'error');
      }
    },
    [staffName, useCloud, uid, authHeaders, addToast, commitState]
  );

  const addSuite = useCallback(
    async (suite: {
      name: string;
      careInstructions: string;
      status?: SuiteStatus;
      guestCat?: string;
      parentEmail?: string;
    }) => {
      if (useCloud && uid) {
        if (!adminToken) {
          addToast('Admin PIN required to add suite', 'error');
          return false;
        }
        const newSuite: CatSuite = {
          id: `S-${shortUuid()}`,
          name: suite.name.trim(),
          status: suite.status || 'Vacant',
          guestCat: (suite.guestCat || '').trim(),
          parentEmail: (suite.parentEmail || '').trim(),
          careInstructions: suite.careInstructions.trim(),
          lastCheckAt: new Date().toISOString(),
          lastAction: 'Suite created',
          photoUrl: '',
          aiReport: '',
          logs: [],
        };
        try {
          await fsCreateSuite(uid, newSuite);
          await fsAddActivity(uid, {
            type: 'suite',
            message: `Added boarding suite ${newSuite.name}`,
            staff: staffName,
          });
          addToast(`Added ${newSuite.name}`);
          return true;
        } catch (err) {
          setFatalError(err instanceof Error ? err : new Error(String(err)));
          return false;
        }
      }

      try {
        const res = await fetch('/api/suites', {
          method: 'POST',
          headers: authHeaders(true),
          body: JSON.stringify({ ...suite, staff: staffName }),
        });
        const json = (await res.json()) as { state?: PawOpsState; error?: string };
        if (!res.ok || !json.state) {
          addToast(json.error || 'Admin PIN required to add suite', 'error');
          return false;
        }
        commitState(json.state);
        addToast(`Added ${suite.name}`);
        return true;
      } catch {
        addToast('Failed to add suite', 'error');
        return false;
      }
    },
    [useCloud, uid, adminToken, authHeaders, staffName, commitState, addToast]
  );

  const deleteSuite = useCallback(
    async (suiteId: string) => {
      if (useCloud && uid) {
        if (!adminToken) {
          addToast('Admin PIN required', 'error');
          return;
        }
        try {
          await fsDeleteSuite(uid, suiteId);
          await fsAddActivity(uid, {
            type: 'suite',
            message: `Removed suite ${suiteId}`,
            staff: staffName,
          });
          addToast('Suite removed', 'info');
        } catch (err) {
          setFatalError(err instanceof Error ? err : new Error(String(err)));
        }
        return;
      }

      try {
        const res = await fetch(`/api/suites/${encodeURIComponent(suiteId)}`, {
          method: 'DELETE',
          headers: authHeaders(true),
          body: JSON.stringify({ staff: staffName }),
        });
        const json = (await res.json()) as { state?: PawOpsState; error?: string };
        if (!res.ok || !json.state) throw new Error(json.error || 'Admin PIN required');
        commitState(json.state);
        addToast('Suite removed', 'info');
      } catch (err) {
        addToast(err instanceof Error ? err.message : 'Failed to remove suite', 'error');
      }
    },
    [useCloud, uid, adminToken, authHeaders, staffName, commitState, addToast]
  );

  // --- INVENTORY ACTIONS ---
  const adjustStock = useCallback(
    async (skuId: string, delta: number) => {
      const currentItem = dataRef.current?.inventory.find((i) => i.id === skuId);
      const nextStock = Math.max(0, (currentItem?.stock ?? 0) + delta);

      setData((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          inventory: prev.inventory.map((i) => (i.id === skuId ? { ...i, stock: nextStock } : i)),
        };
      });

      if (useCloud && uid) {
        try {
          const finalStock = await fsAdjustStock(uid, skuId, delta);
          await fsAddActivity(uid, {
            type: 'inventory',
            message: `${currentItem?.name || skuId} stock ${delta >= 0 ? `+${delta}` : delta} (now ${finalStock})`,
            staff: staffName,
          });
        } catch (err) {
          setFatalError(err instanceof Error ? err : new Error(String(err)));
        }
        return;
      }

      try {
        const res = await fetch(`/api/inventory/${encodeURIComponent(skuId)}/stock`, {
          method: 'PATCH',
          headers: authHeaders(true),
          body: JSON.stringify({ delta, staff: staffName }),
        });
        const json = (await res.json()) as { state?: PawOpsState; error?: string };
        if (!res.ok || !json.state) throw new Error(json.error || 'Failed to update stock');
        commitState(json.state);
      } catch (err) {
        addToast(err instanceof Error ? err.message : 'Stock sync failed', 'error');
      }
    },
    [useCloud, uid, authHeaders, staffName, commitState, addToast]
  );

  const verifyInventoryItem = useCallback(
    async (skuId: string) => {
      const now = new Date().toISOString();
      const currentItem = dataRef.current?.inventory.find((i) => i.id === skuId);

      setData((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          inventory: prev.inventory.map((i) => (i.id === skuId ? { ...i, verifiedAt: now } : i)),
        };
      });
      addToast('Shelf count verified');

      if (useCloud && uid) {
        try {
          await fsVerifyInventory(uid, skuId, now);
          await fsAddActivity(uid, {
            type: 'inventory',
            message: `Audit verified ${currentItem?.name || skuId} (${currentItem?.stock ?? 0} units)`,
            staff: staffName,
          });
        } catch (err) {
          setFatalError(err instanceof Error ? err : new Error(String(err)));
        }
        return;
      }

      try {
        const res = await fetch(`/api/inventory/${encodeURIComponent(skuId)}/verify`, {
          method: 'POST',
          headers: authHeaders(true),
          body: JSON.stringify({ staff: staffName }),
        });
        const json = (await res.json()) as { state?: PawOpsState };
        if (res.ok && json.state) commitState(json.state);
      } catch {
        // Optimistic value remains
      }
    },
    [useCloud, uid, authHeaders, staffName, commitState, addToast]
  );

  const addInventoryItem = useCallback(
    async (item: {
      name: string;
      category: InventoryCategory;
      stock: number;
      minThreshold: number;
      photoUrl: string;
    }) => {
      if (useCloud && uid) {
        const newItem = {
          id: `SKU-${shortUuid()}`,
          name: item.name.trim(),
          category: item.category,
          stock: Math.max(0, Math.round(item.stock)),
          minThreshold: Math.max(1, Math.round(item.minThreshold)),
          photoUrl: item.photoUrl || '',
          verifiedAt: new Date().toISOString(),
        };
        try {
          await fsCreateInventory(uid, newItem);
          await fsAddActivity(uid, {
            type: 'inventory',
            message: `Added SKU ${newItem.name} (${newItem.stock} in stock)`,
            staff: staffName,
          });
          addToast(`Saved "${newItem.name}" to Shelf Stock`);
          return true;
        } catch (err) {
          setFatalError(err instanceof Error ? err : new Error(String(err)));
          return false;
        }
      }

      try {
        const res = await fetch('/api/inventory', {
          method: 'POST',
          headers: authHeaders(true),
          body: JSON.stringify({ ...item, staff: staffName }),
        });
        const json = (await res.json()) as { state?: PawOpsState; error?: string };
        if (!res.ok || !json.state) {
          addToast(json.error || 'Could not save SKU', 'error');
          return false;
        }
        commitState(json.state);
        addToast(`Saved "${item.name}" to Shelf Stock`);
        return true;
      } catch {
        addToast('Failed to add inventory item', 'error');
        return false;
      }
    },
    [useCloud, uid, authHeaders, staffName, commitState, addToast]
  );

  const updateInventoryPhoto = useCallback(
    async (skuId: string, photoUrl: string) => {
      setData((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          inventory: prev.inventory.map((i) => (i.id === skuId ? { ...i, photoUrl } : i)),
        };
      });

      if (useCloud && uid) {
        try {
          await fsUpdateInventoryPhoto(uid, skuId, photoUrl);
          addToast('Product photo updated');
        } catch (err) {
          setFatalError(err instanceof Error ? err : new Error(String(err)));
        }
        return;
      }

      try {
        const res = await fetch(`/api/inventory/${encodeURIComponent(skuId)}/photo`, {
          method: 'PATCH',
          headers: authHeaders(true),
          body: JSON.stringify({ photoUrl, staff: staffName }),
        });
        const json = (await res.json()) as { state?: PawOpsState; error?: string };
        if (!res.ok || !json.state) throw new Error(json.error || 'Failed to update photo');
        commitState(json.state);
        addToast('Product photo updated');
      } catch (err) {
        addToast(err instanceof Error ? err.message : 'Photo update failed', 'error');
      }
    },
    [useCloud, uid, authHeaders, staffName, commitState, addToast]
  );

  const updateInventoryThreshold = useCallback(
    async (skuId: string, minThreshold: number) => {
      setData((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          inventory: prev.inventory.map((i) => (i.id === skuId ? { ...i, minThreshold } : i)),
        };
      });

      if (useCloud && uid) {
        if (!adminToken) {
          addToast('Admin PIN required', 'error');
          return;
        }
        try {
          await fsSetInventoryThreshold(uid, skuId, minThreshold);
        } catch (err) {
          setFatalError(err instanceof Error ? err : new Error(String(err)));
        }
        return;
      }

      try {
        const res = await fetch(`/api/inventory/${encodeURIComponent(skuId)}/threshold`, {
          method: 'PATCH',
          headers: authHeaders(true),
          body: JSON.stringify({ minThreshold, staff: staffName }),
        });
        const json = (await res.json()) as { state?: PawOpsState; error?: string };
        if (!res.ok || !json.state) throw new Error(json.error || 'Admin PIN required');
        commitState(json.state);
      } catch (err) {
        addToast(err instanceof Error ? err.message : 'Could not update threshold', 'error');
      }
    },
    [useCloud, uid, adminToken, authHeaders, staffName, commitState, addToast]
  );

  const deleteInventoryItem = useCallback(
    async (skuId: string) => {
      if (useCloud && uid) {
        if (!adminToken) {
          addToast('Admin PIN required', 'error');
          return;
        }
        try {
          await fsDeleteInventory(uid, skuId);
          await fsAddActivity(uid, {
            type: 'inventory',
            message: `Deleted SKU ${skuId}`,
            staff: staffName,
          });
          addToast('SKU removed from inventory', 'info');
        } catch (err) {
          setFatalError(err instanceof Error ? err : new Error(String(err)));
        }
        return;
      }

      try {
        const res = await fetch(`/api/inventory/${encodeURIComponent(skuId)}`, {
          method: 'DELETE',
          headers: authHeaders(true),
          body: JSON.stringify({ staff: staffName }),
        });
        const json = (await res.json()) as { state?: PawOpsState; error?: string };
        if (!res.ok || !json.state) throw new Error(json.error || 'Admin PIN required');
        commitState(json.state);
        addToast('SKU removed from inventory', 'info');
      } catch (err) {
        addToast(err instanceof Error ? err.message : 'Failed to delete SKU', 'error');
      }
    },
    [useCloud, uid, adminToken, authHeaders, staffName, commitState, addToast]
  );

  // --- ROSTER & HANDOVER ACTIONS ---
  const toggleTaskDone = useCallback(
    async (taskId: string) => {
      const target = dataRef.current?.roster.find((t) => t.id === taskId);
      const nextCompleted = !(target?.completed ?? false);
      const meta = getEffectiveEventMeta();
      const nextCompletedAt = nextCompleted ? meta.occurredAt : null;

      setData((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          roster: prev.roster.map((t) =>
            t.id === taskId
              ? {
                  ...t,
                  completed: nextCompleted,
                  completedAt: nextCompletedAt,
                  occurredAt: nextCompleted ? meta.occurredAt : null,
                  recordedAt: nextCompleted ? meta.recordedAt : null,
                  completedBy: nextCompleted ? meta.actorStaff : '',
                  loggedByManager: nextCompleted ? meta.loggedByManager : false,
                }
              : t
          ),
        };
      });

      if (useCloud && uid) {
        try {
          await fsToggleRosterTask(uid, taskId, nextCompleted, nextCompletedAt, {
            occurredAt: nextCompleted ? meta.occurredAt : null,
            recordedAt: nextCompleted ? meta.recordedAt : null,
            completedBy: nextCompleted ? meta.actorStaff : '',
            loggedByManager: nextCompleted ? meta.loggedByManager : false,
          });
          await fsAddActivity(uid, {
            type: 'roster',
            message: `${nextCompleted ? 'Completed' : 'Reopened'} "${target?.title || taskId}"${
              nextCompleted && meta.loggedByManager ? ' (Logged by Manager)' : ''
            }`,
            staff: meta.actorStaff,
          });
          addToast(
            nextCompleted && meta.loggedByManager
              ? `Task marked done for ${meta.actorStaff} (Manager Proxy)`
              : 'Roster task updated'
          );
        } catch (err) {
          setFatalError(err instanceof Error ? err : new Error(String(err)));
        }
        return;
      }

      try {
        const res = await fetch(`/api/roster/${encodeURIComponent(taskId)}/toggle`, {
          method: 'PATCH',
          headers: authHeaders(true),
          body: JSON.stringify({
            completed: nextCompleted,
            staff: meta.actorStaff,
            occurredAt: meta.occurredAt,
            loggedByManager: meta.loggedByManager,
          }),
        });
        const json = (await res.json()) as { state?: PawOpsState; error?: string };
        if (!res.ok || !json.state) {
          if (target) {
            setData((prev) =>
              prev
                ? { ...prev, roster: prev.roster.map((t) => (t.id === taskId ? target : t)) }
                : prev
            );
          }
          throw new Error(json.error || 'Could not update task');
        }
        commitState(json.state);
        addToast('Roster task updated');
      } catch (err) {
        addToast(err instanceof Error ? err.message : 'Roster sync failed', 'error');
      }
    },
    [getEffectiveEventMeta, useCloud, uid, authHeaders, commitState, addToast]
  );

  const addRosterTask = useCallback(
    async (task: { title: string; assignedTo: string; dueTime: string; date?: string }) => {
      if (useCloud && uid) {
        if (!adminToken) {
          addToast('Admin PIN required to assign tasks', 'error');
          return false;
        }
        const dateStr = task.date || getLocalDateString();
        const dueIso = new Date(`${dateStr}T${task.dueTime || '18:00'}:00`).toISOString();
        const newTask = {
          id: `TSK-${shortUuid()}`,
          title: task.title.trim(),
          assignedTo: task.assignedTo.trim(),
          date: dateStr,
          dueTime: task.dueTime || '18:00',
          dueIso,
          completed: false,
          completedAt: null,
          occurredAt: null,
          recordedAt: null,
          completedBy: '',
          loggedByManager: false,
        };
        try {
          await fsCreateRosterTask(uid, newTask);
          await fsAddActivity(uid, {
            type: 'roster',
            message: `Assigned "${newTask.title}" to ${newTask.assignedTo}`,
            staff: staffName,
          });
          addToast(`Assigned task to ${newTask.assignedTo}`);
          return true;
        } catch (err) {
          setFatalError(err instanceof Error ? err : new Error(String(err)));
          return false;
        }
      }

      try {
        const res = await fetch('/api/roster', {
          method: 'POST',
          headers: authHeaders(true),
          body: JSON.stringify({ ...task, staff: staffName }),
        });
        const json = (await res.json()) as { state?: PawOpsState; error?: string };
        if (!res.ok || !json.state) {
          addToast(json.error || 'Admin PIN required to assign tasks', 'error');
          return false;
        }
        commitState(json.state);
        addToast(`Assigned task to ${task.assignedTo}`);
        return true;
      } catch {
        addToast('Failed to assign task', 'error');
        return false;
      }
    },
    [useCloud, uid, adminToken, authHeaders, staffName, commitState, addToast]
  );

  const logHandover = useCallback(
    async (notes: string) => {
      if (!notes.trim()) return;
      if (useCloud && uid) {
        const now = new Date().toISOString();
        try {
          await fsCreateHandover(uid, {
            id: `HO-${shortUuid()}`,
            staff: staffName,
            notes: notes.trim(),
            timestamp: now,
          });
          await fsAddActivity(uid, {
            type: 'handover',
            message: `Shift handover logged by ${staffName}`,
            staff: staffName,
          });
          addToast('Shift handover logged');
        } catch (err) {
          setFatalError(err instanceof Error ? err : new Error(String(err)));
        }
        return;
      }

      try {
        const res = await fetch('/api/handovers', {
          method: 'POST',
          headers: authHeaders(true),
          body: JSON.stringify({ notes: notes.trim(), staff: staffName }),
        });
        const json = (await res.json()) as { state?: PawOpsState; error?: string };
        if (!res.ok || !json.state) throw new Error(json.error || 'Could not log handover');
        commitState(json.state);
        addToast('Shift handover logged');
      } catch (err) {
        addToast(err instanceof Error ? err.message : 'Failed to log handover', 'error');
      }
    },
    [useCloud, uid, authHeaders, staffName, commitState, addToast]
  );

  // --- EMPLOYEE HIERARCHY CARDS ---
  const addEmployee = useCallback(
    async (employee: EmployeePayload) => {
      if (useCloud && uid) {
        if (!adminToken) {
          addToast('Admin PIN required to add employee card', 'error');
          return false;
        }
        const newEmp: EmployeeCard = {
          id: `EMP-${shortUuid()}`,
          ...employee,
        };
        try {
          await fsCreateEmployee(uid, newEmp);
          await fsAddActivity(uid, {
            type: 'employee',
            message: `Added ${newEmp.name} (${newEmp.hierarchyLabel}) to team hierarchy`,
            staff: staffName,
          });
          addToast(`Added ${newEmp.name} to team`);
          return true;
        } catch (err) {
          setFatalError(err instanceof Error ? err : new Error(String(err)));
          return false;
        }
      }

      try {
        const res = await fetch('/api/employees', {
          method: 'POST',
          headers: authHeaders(true),
          body: JSON.stringify({ ...employee, staff: staffName }),
        });
        const json = (await res.json()) as { state?: PawOpsState; error?: string };
        if (!res.ok || !json.state) {
          addToast(json.error || 'Could not add employee card', 'error');
          return false;
        }
        commitState(json.state);
        addToast(`Added ${employee.name} to team`);
        return true;
      } catch {
        addToast('Failed to add employee card', 'error');
        return false;
      }
    },
    [useCloud, uid, adminToken, authHeaders, staffName, commitState, addToast]
  );

  const updateEmployee = useCallback(
    async (employeeId: string, patch: Partial<EmployeePayload>) => {
      setData((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          employees: prev.employees.map((e) => (e.id === employeeId ? { ...e, ...patch } : e)),
        };
      });

      if (useCloud && uid) {
        try {
          await fsUpdateEmployee(uid, employeeId, patch);
          const emp = dataRef.current?.employees.find((e) => e.id === employeeId);
          await fsAddActivity(uid, {
            type: 'employee',
            message: `Updated ${patch.name || emp?.name || employeeId}${patch.status ? ` · ${patch.status}` : ''}`,
            staff: staffName,
          });
          addToast('Employee card updated');
          return true;
        } catch (err) {
          setFatalError(err instanceof Error ? err : new Error(String(err)));
          return false;
        }
      }

      try {
        const res = await fetch(`/api/employees/${encodeURIComponent(employeeId)}`, {
          method: 'PATCH',
          headers: authHeaders(true),
          body: JSON.stringify({ ...patch, staff: staffName }),
        });
        const json = (await res.json()) as { state?: PawOpsState; error?: string };
        if (!res.ok || !json.state) throw new Error(json.error || 'Failed to update employee');
        commitState(json.state);
        addToast('Employee card updated');
        return true;
      } catch (err) {
        addToast(err instanceof Error ? err.message : 'Could not update employee', 'error');
        return false;
      }
    },
    [useCloud, uid, authHeaders, staffName, commitState, addToast]
  );

  const deleteEmployee = useCallback(
    async (employeeId: string) => {
      if (useCloud && uid) {
        if (!adminToken) {
          addToast('Admin PIN required to remove employee card', 'error');
          return;
        }
        try {
          await fsDeleteEmployee(uid, employeeId);
          await fsAddActivity(uid, {
            type: 'employee',
            message: `Removed employee card ${employeeId}`,
            staff: staffName,
          });
          addToast('Employee card removed', 'info');
        } catch (err) {
          setFatalError(err instanceof Error ? err : new Error(String(err)));
        }
        return;
      }

      try {
        const res = await fetch(`/api/employees/${encodeURIComponent(employeeId)}`, {
          method: 'DELETE',
          headers: authHeaders(true),
          body: JSON.stringify({ staff: staffName }),
        });
        const json = (await res.json()) as { state?: PawOpsState; error?: string };
        if (!res.ok || !json.state) throw new Error(json.error || 'Admin PIN required');
        commitState(json.state);
        addToast('Employee card removed', 'info');
      } catch (err) {
        addToast(err instanceof Error ? err.message : 'Failed to remove employee', 'error');
      }
    },
    [useCloud, uid, adminToken, authHeaders, staffName, commitState, addToast]
  );

  // --- DAILY STAFF CHECK-IN / CLOCK-OUT (WITH MANAGER PROXY + BACKDATED TIME) ---
  const clockInShift = useCallback(
    async (startNote: string, targetStaffName?: string) => {
      const meta = getEffectiveEventMeta(targetStaffName);
      const today = getLocalDateString(new Date(meta.occurredAt));

      if (useCloud && uid) {
        const alreadyOpen = (dataRef.current?.checkins || []).find(
          (c) =>
            c.staffName.toLowerCase() === meta.actorStaff.toLowerCase() &&
            c.date === today &&
            c.status === 'Clocked In'
        );
        if (alreadyOpen) {
          addToast(`${meta.actorStaff} is already clocked in for today`, 'info');
          return true;
        }

        const newCheckIn: ShiftCheckIn = {
          id: `CHK-${shortUuid()}`,
          staffName: meta.actorStaff,
          date: today,
          status: 'Clocked In',
          clockInAt: meta.occurredAt,
          clockOutAt: '',
          startNote: startNote.trim(),
          occurredAt: meta.occurredAt,
          recordedAt: meta.recordedAt,
          loggedByManager: meta.loggedByManager,
          managerName: meta.managerName,
        };
        try {
          await fsClockIn(uid, newCheckIn);
          const matchingEmp = dataRef.current?.employees.find((e) =>
            matchesStaffName(e.name, meta.actorStaff)
          );
          if (matchingEmp) {
            await fsUpdateEmployee(uid, matchingEmp.id, {
              status: 'On Duty',
              statusNote: startNote.trim() || matchingEmp.statusNote,
            });
          }
          await fsAddActivity(uid, {
            type: 'roster',
            message: `${meta.actorStaff} clocked in${
              meta.loggedByManager ? ' (Logged by Manager)' : ''
            }${startNote.trim() ? `: "${startNote.trim()}"` : ''}`,
            staff: meta.loggedByManager ? meta.managerName || staffName : meta.actorStaff,
          });
          addToast(
            meta.loggedByManager
              ? `${meta.actorStaff} clocked in (Logged by Manager)`
              : `${meta.actorStaff} clocked in for shift`
          );
          return true;
        } catch (err) {
          setFatalError(err instanceof Error ? err : new Error(String(err)));
          return false;
        }
      }

      try {
        const res = await fetch('/api/checkins/clock-in', {
          method: 'POST',
          headers: authHeaders(true),
          body: JSON.stringify({
            staffName: meta.actorStaff,
            date: today,
            startNote: startNote.trim(),
            occurredAt: meta.occurredAt,
            loggedByManager: meta.loggedByManager,
            managerName: meta.managerName,
          }),
        });
        const json = (await res.json()) as {
          alreadyClockedIn?: boolean;
          state?: PawOpsState;
          error?: string;
        };
        if (!res.ok || !json.state) {
          addToast(json.error || 'Could not clock in', 'error');
          return false;
        }
        commitState(json.state);
        if (json.alreadyClockedIn) {
          addToast(`${meta.actorStaff} is already clocked in for today`, 'info');
        } else {
          addToast(
            meta.loggedByManager
              ? `${meta.actorStaff} clocked in (Logged by Manager)`
              : `${meta.actorStaff} clocked in for shift`
          );
        }
        return true;
      } catch {
        addToast('Failed to clock in', 'error');
        return false;
      }
    },
    [getEffectiveEventMeta, useCloud, uid, authHeaders, staffName, commitState, addToast]
  );

  const clockOutShift = useCallback(
    async (checkInId: string) => {
      const target = dataRef.current?.checkins.find((c) => c.id === checkInId);
      const meta = getEffectiveEventMeta(target?.staffName);

      if (useCloud && uid) {
        try {
          await fsClockOut(uid, checkInId, meta.occurredAt, {
            occurredAt: meta.occurredAt,
            recordedAt: meta.recordedAt,
            loggedByManager: meta.loggedByManager,
            managerName: meta.managerName,
          });
          if (target) {
            const matchingEmp = dataRef.current?.employees.find((e) =>
              matchesStaffName(e.name, target.staffName)
            );
            if (matchingEmp) {
              await fsUpdateEmployee(uid, matchingEmp.id, {
                status: 'Off Shift',
                statusNote: 'Shift completed',
              });
            }
            await fsAddActivity(uid, {
              type: 'roster',
              message: `${target.staffName} clocked out${
                meta.loggedByManager ? ' (Logged by Manager)' : ''
              }`,
              staff: meta.loggedByManager ? meta.managerName || staffName : target.staffName,
            });
          }
          addToast(
            meta.loggedByManager ? 'Clocked out (Logged by Manager)' : 'Clocked out of shift',
            'info'
          );
          return true;
        } catch (err) {
          setFatalError(err instanceof Error ? err : new Error(String(err)));
          return false;
        }
      }

      try {
        const res = await fetch(`/api/checkins/${encodeURIComponent(checkInId)}/clock-out`, {
          method: 'PATCH',
          headers: authHeaders(true),
          body: JSON.stringify({
            staff: meta.actorStaff,
            occurredAt: meta.occurredAt,
            loggedByManager: meta.loggedByManager,
            managerName: meta.managerName,
          }),
        });
        const json = (await res.json()) as { state?: PawOpsState; error?: string };
        if (!res.ok || !json.state) throw new Error(json.error || 'Could not clock out');
        commitState(json.state);
        addToast(
          meta.loggedByManager ? 'Clocked out (Logged by Manager)' : 'Clocked out of shift',
          'info'
        );
        return true;
      } catch (err) {
        addToast(err instanceof Error ? err.message : 'Clock-out failed', 'error');
        return false;
      }
    },
    [getEffectiveEventMeta, useCloud, uid, authHeaders, staffName, commitState, addToast]
  );

  // --- CUSTOMER DATABASE & HOLOGRAPHIC PET COLLECTOR CARDS ---
  const addCustomer = useCallback(
    async (
      customer: CustomerPayload,
      initialPet?: Omit<PetPayload, 'customerId'> | null
    ): Promise<CustomerProfile | null> => {
      if (useCloud && uid) {
        if (!adminToken) {
          addToast('Manager PIN required to add customer records', 'error');
          return null;
        }
        const newId = computeNextCustomerId(dataRef.current?.customers || []);
        const visits = Math.max(0, Math.min(10000, Math.round(Number(customer.visitCount ?? 1))));
        const nowIso = new Date().toISOString();
        const newCustomer: CustomerProfile = {
          id: newId,
          name: customer.name.trim(),
          phone: customer.phone.trim(),
          email: customer.email.trim(),
          visitCount: visits,
          lastVisitAt: visits > 0 ? nowIso : '',
          emergencyVetName: customer.emergencyVetName.trim(),
          emergencyVetPhone: customer.emergencyVetPhone.trim(),
          notes: customer.notes.trim(),
        };
        const petDoc: PetProfile | null =
          initialPet && initialPet.name.trim()
            ? {
                id: `PET-${shortUuid()}`,
                customerId: newId,
                petType: initialPet.petType === 'Cat' ? 'Cat' : 'Dog',
                name: initialPet.name.trim(),
                breed: initialPet.breed.trim() || 'Mixed Breed',
                ageLabel: initialPet.ageLabel.trim(),
                weightKg: initialPet.weightKg.trim(),
                behaviour: initialPet.behaviour.trim(),
                medicalCondition: initialPet.medicalCondition.trim(),
                vaccinationName: initialPet.vaccinationName.trim(),
                vaccinationDueDate: initialPet.vaccinationDueDate.trim(),
                photoUrl: initialPet.photoUrl || '',
              }
            : null;
        try {
          await fsCreateCustomer(uid, newCustomer, petDoc);
          await fsAddActivity(uid, {
            type: 'clients',
            message: petDoc
              ? `Registered customer ${newCustomer.id} (${newCustomer.name}) with ${petDoc.petType} "${petDoc.name}"`
              : `Registered customer ${newCustomer.id} (${newCustomer.name})`,
            staff: staffName,
          });
          addToast(`Registered ${newCustomer.name} (${newCustomer.id})`);
          return newCustomer;
        } catch (err) {
          setFatalError(err instanceof Error ? err : new Error(String(err)));
          return null;
        }
      }

      try {
        const res = await fetch('/api/customers', {
          method: 'POST',
          headers: authHeaders(true),
          body: JSON.stringify({
            ...customer,
            initialPet: initialPet && initialPet.name.trim() ? initialPet : undefined,
            staff: staffName,
          }),
        });
        const json = (await res.json()) as {
          customer?: CustomerProfile;
          state?: PawOpsState;
          error?: string;
        };
        if (!res.ok || !json.state || !json.customer) {
          addToast(json.error || 'Manager PIN required to add customer', 'error');
          return null;
        }
        commitState(json.state);
        addToast(`Registered ${json.customer.name} (${json.customer.id})`);
        return json.customer;
      } catch {
        addToast('Failed to register customer', 'error');
        return null;
      }
    },
    [useCloud, uid, adminToken, authHeaders, staffName, commitState, addToast]
  );

  const updateCustomer = useCallback(
    async (customerId: string, patch: Partial<CustomerPayload>): Promise<boolean> => {
      if (useCloud && uid) {
        if (!adminToken) {
          addToast('Manager PIN required to edit customer details', 'error');
          return false;
        }
        try {
          await fsUpdateCustomer(uid, customerId, patch);
          const existing = dataRef.current?.customers.find((c) => c.id === customerId);
          await fsAddActivity(uid, {
            type: 'clients',
            message: `Updated customer ${customerId} (${patch.name || existing?.name || customerId})`,
            staff: staffName,
          });
          addToast('Customer profile updated');
          return true;
        } catch (err) {
          setFatalError(err instanceof Error ? err : new Error(String(err)));
          return false;
        }
      }

      try {
        const res = await fetch(`/api/customers/${encodeURIComponent(customerId)}`, {
          method: 'PATCH',
          headers: authHeaders(true),
          body: JSON.stringify({ ...patch, staff: staffName }),
        });
        const json = (await res.json()) as { state?: PawOpsState; error?: string };
        if (!res.ok || !json.state) {
          addToast(json.error || 'Manager PIN required to edit customer', 'error');
          return false;
        }
        commitState(json.state);
        addToast('Customer profile updated');
        return true;
      } catch {
        addToast('Failed to update customer profile', 'error');
        return false;
      }
    },
    [useCloud, uid, adminToken, authHeaders, staffName, commitState, addToast]
  );

  const deleteCustomer = useCallback(
    async (customerId: string) => {
      const linkedPetIds = (dataRef.current?.pets || [])
        .filter((p) => p.customerId === customerId)
        .map((p) => p.id);

      if (useCloud && uid) {
        if (!adminToken) {
          addToast('Manager PIN required to delete customer', 'error');
          return;
        }
        try {
          await fsDeleteCustomerAndPets(uid, customerId, linkedPetIds);
          await fsAddActivity(uid, {
            type: 'clients',
            message: `Removed customer ${customerId} (${linkedPetIds.length} linked pet cards)`,
            staff: staffName,
          });
          addToast('Customer and linked pet cards removed', 'info');
        } catch (err) {
          setFatalError(err instanceof Error ? err : new Error(String(err)));
        }
        return;
      }

      try {
        const res = await fetch(`/api/customers/${encodeURIComponent(customerId)}`, {
          method: 'DELETE',
          headers: authHeaders(true),
          body: JSON.stringify({ staff: staffName }),
        });
        const json = (await res.json()) as { state?: PawOpsState; error?: string };
        if (!res.ok || !json.state) throw new Error(json.error || 'Manager PIN required');
        commitState(json.state);
        addToast('Customer and linked pet cards removed', 'info');
      } catch (err) {
        addToast(err instanceof Error ? err.message : 'Failed to delete customer', 'error');
      }
    },
    [useCloud, uid, adminToken, authHeaders, staffName, commitState, addToast]
  );

  const incrementCustomerVisit = useCallback(
    async (customerId: string): Promise<boolean> => {
      const target = dataRef.current?.customers.find((c) => c.id === customerId);
      const prevVisits = target?.visitCount ?? 0;
      const prevTier = getLoyaltyTier(prevVisits).tier;
      const nextVisits = Math.min(10000, prevVisits + 1);
      const nextTierInfo = getLoyaltyTier(nextVisits);
      const meta = getEffectiveEventMeta();

      setData((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          customers: prev.customers.map((c) =>
            c.id === customerId
              ? { ...c, visitCount: nextVisits, lastVisitAt: meta.occurredAt }
              : c
          ),
        };
      });

      const upgraded = nextTierInfo.tier !== prevTier;
      addToast(
        upgraded
          ? `${target?.name || customerId} reached Visit #${nextVisits} — Upgraded to ${nextTierInfo.label}!`
          : `Logged Visit #${nextVisits} for ${target?.name || customerId}`
      );

      if (useCloud && uid) {
        try {
          const finalCount = await fsIncrementCustomerVisit(uid, customerId, meta.occurredAt);
          await fsAddActivity(uid, {
            type: 'clients',
            message: `Logged Visit #${finalCount} for ${target?.name || customerId} (${customerId})`,
            staff: meta.actorStaff,
          });
          return true;
        } catch (err) {
          setFatalError(err instanceof Error ? err : new Error(String(err)));
          return false;
        }
      }

      try {
        const res = await fetch(`/api/customers/${encodeURIComponent(customerId)}/visit`, {
          method: 'POST',
          headers: authHeaders(true),
          body: JSON.stringify({
            staff: meta.actorStaff,
            occurredAt: meta.occurredAt,
            loggedByManager: meta.loggedByManager,
          }),
        });
        const json = (await res.json()) as { state?: PawOpsState; error?: string };
        if (!res.ok || !json.state) throw new Error(json.error || 'Could not log visit');
        commitState(json.state);
        return true;
      } catch (err) {
        if (target) {
          setData((prev) =>
            prev
              ? { ...prev, customers: prev.customers.map((c) => (c.id === customerId ? target : c)) }
              : prev
          );
        }
        addToast(err instanceof Error ? err.message : 'Failed to log visit', 'error');
        return false;
      }
    },
    [getEffectiveEventMeta, useCloud, uid, authHeaders, commitState, addToast]
  );

  const addPet = useCallback(
    async (pet: PetPayload): Promise<PetProfile | null> => {
      if (useCloud && uid) {
        if (!adminToken) {
          addToast('Manager PIN required to add pet cards', 'error');
          return null;
        }
        const newPet: PetProfile = {
          id: `PET-${shortUuid()}`,
          customerId: pet.customerId,
          petType: pet.petType === 'Cat' ? 'Cat' : 'Dog',
          name: pet.name.trim(),
          breed: pet.breed.trim() || 'Mixed Breed',
          ageLabel: pet.ageLabel.trim(),
          weightKg: pet.weightKg.trim(),
          behaviour: pet.behaviour.trim(),
          medicalCondition: pet.medicalCondition.trim(),
          vaccinationName: pet.vaccinationName.trim(),
          vaccinationDueDate: pet.vaccinationDueDate.trim(),
          photoUrl: pet.photoUrl || '',
        };
        try {
          await fsCreatePet(uid, newPet);
          await fsAddActivity(uid, {
            type: 'clients',
            message: `Added ${newPet.petType} "${newPet.name}" under ${newPet.customerId}`,
            staff: staffName,
          });
          addToast(`Created collector card for ${newPet.name}`);
          return newPet;
        } catch (err) {
          setFatalError(err instanceof Error ? err : new Error(String(err)));
          return null;
        }
      }

      try {
        const res = await fetch('/api/pets', {
          method: 'POST',
          headers: authHeaders(true),
          body: JSON.stringify({ ...pet, staff: staffName }),
        });
        const json = (await res.json()) as {
          pet?: PetProfile;
          state?: PawOpsState;
          error?: string;
        };
        if (!res.ok || !json.state || !json.pet) {
          addToast(json.error || 'Manager PIN required to add pet', 'error');
          return null;
        }
        commitState(json.state);
        addToast(`Created collector card for ${json.pet.name}`);
        return json.pet;
      } catch {
        addToast('Failed to add pet card', 'error');
        return null;
      }
    },
    [useCloud, uid, adminToken, authHeaders, staffName, commitState, addToast]
  );

  const updatePet = useCallback(
    async (petId: string, patch: Partial<Omit<PetPayload, 'customerId'>>): Promise<boolean> => {
      if (useCloud && uid) {
        if (!adminToken) {
          addToast('Manager PIN required to edit pet card', 'error');
          return false;
        }
        try {
          await fsUpdatePet(uid, petId, patch);
          const existing = dataRef.current?.pets.find((p) => p.id === petId);
          await fsAddActivity(uid, {
            type: 'clients',
            message: `Updated pet card for ${patch.name || existing?.name || petId}`,
            staff: staffName,
          });
          addToast('Pet collector card updated');
          return true;
        } catch (err) {
          setFatalError(err instanceof Error ? err : new Error(String(err)));
          return false;
        }
      }

      try {
        const res = await fetch(`/api/pets/${encodeURIComponent(petId)}`, {
          method: 'PATCH',
          headers: authHeaders(true),
          body: JSON.stringify({ ...patch, staff: staffName }),
        });
        const json = (await res.json()) as { state?: PawOpsState; error?: string };
        if (!res.ok || !json.state) {
          addToast(json.error || 'Manager PIN required to edit pet card', 'error');
          return false;
        }
        commitState(json.state);
        addToast('Pet collector card updated');
        return true;
      } catch {
        addToast('Failed to update pet card', 'error');
        return false;
      }
    },
    [useCloud, uid, adminToken, authHeaders, staffName, commitState, addToast]
  );

  const deletePet = useCallback(
    async (petId: string) => {
      const existing = dataRef.current?.pets.find((p) => p.id === petId);
      if (useCloud && uid) {
        if (!adminToken) {
          addToast('Manager PIN required to remove pet card', 'error');
          return;
        }
        try {
          await fsDeletePet(uid, petId);
          await fsAddActivity(uid, {
            type: 'clients',
            message: `Removed pet card "${existing?.name || petId}"`,
            staff: staffName,
          });
          addToast('Pet card removed', 'info');
        } catch (err) {
          setFatalError(err instanceof Error ? err : new Error(String(err)));
        }
        return;
      }

      try {
        const res = await fetch(`/api/pets/${encodeURIComponent(petId)}`, {
          method: 'DELETE',
          headers: authHeaders(true),
          body: JSON.stringify({ staff: staffName }),
        });
        const json = (await res.json()) as { state?: PawOpsState; error?: string };
        if (!res.ok || !json.state) throw new Error(json.error || 'Manager PIN required');
        commitState(json.state);
        addToast('Pet card removed', 'info');
      } catch (err) {
        addToast(err instanceof Error ? err.message : 'Failed to remove pet card', 'error');
      }
    },
    [useCloud, uid, adminToken, authHeaders, staffName, commitState, addToast]
  );

  const staffOptions = useMemo(() => {
    const names = (data?.employees || []).map((e) => e.name).filter(Boolean);
    const merged = Array.from(new Set(names.length > 0 ? names : FALLBACK_STAFF_OPTIONS));
    if (staffName && !merged.includes(staffName)) {
      return [staffName, ...merged];
    }
    return merged;
  }, [data?.employees, staffName]);

  const metrics = useMemo(() => {
    const today = getLocalDateString();
    const clockedInToday = (data?.checkins || []).filter(
      (c) => c.status === 'Clocked In' && c.date === today
    ).length;
    const empOnDuty = (data?.employees || []).filter((e) => e.status === 'On Duty').length;
    const vaxAlertCount = (data?.pets || []).filter((p) => {
      const st = getVaccinationStatus(p.vaccinationDueDate).status;
      return st === 'Overdue' || st === 'Due Soon';
    }).length;
    return {
      activeSuites: data?.suites.filter((s) => s.status === 'Occupied').length ?? 0,
      totalSuites: data?.suites.length ?? 0,
      lowStockCount: data?.inventory.filter((i) => i.stock <= i.minThreshold).length ?? 0,
      overdueTasks: data?.roster.filter((t) => getTaskStatus(t) === 'Overdue').length ?? 0,
      staffOnDuty: Math.max(clockedInToday, empOnDuty),
      vaxAlertCount,
    };
  }, [data]);

  return (
    <AppContext.Provider
      value={{
        data,
        loading,
        firebaseUser,
        authReady,
        cloudSynced,
        workspaceToken,
        invalidateWorkspaceToken,
        signInWithGoogleAccount,
        signOutAccount,
        metrics,
        darkMode,
        setDarkMode,
        staffName,
        setStaffName,
        staffOptions,
        isAdmin: Boolean(adminToken),
        adminToken,
        unlockAdmin,
        lockAdmin,
        changeAdminPin,
        proxyStaff,
        setProxyStaff,
        backdatePreset,
        setBackdatePreset,
        customEventDate,
        setCustomEventDate,
        customEventTime,
        setCustomEventTime,
        getEffectiveEventMeta,
        toasts,
        addToast,
        dismissToast,
        logSuiteCare,
        updateSuiteDetails,
        addSuite,
        deleteSuite,
        adjustStock,
        verifyInventoryItem,
        addInventoryItem,
        updateInventoryPhoto,
        updateInventoryThreshold,
        deleteInventoryItem,
        toggleTaskDone,
        addRosterTask,
        logHandover,
        addEmployee,
        updateEmployee,
        deleteEmployee,
        clockInShift,
        clockOutShift,
        addCustomer,
        updateCustomer,
        deleteCustomer,
        incrementCustomerVisit,
        addPet,
        updatePet,
        deletePet,
      }}
    >
      {children}
    </AppContext.Provider>
  );
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
