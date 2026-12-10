import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import type { NextFunction, Request, Response } from 'express';
import { createInitialSeed } from './server/seed.ts';
import type {
  ActivityEntry,
  CareAction,
  CatSuite,
  CustomerProfile,
  EmployeeCard,
  EmployeeStatus,
  HierarchyLabel,
  InventoryCategory,
  InventoryItem,
  PawOpsState,
  PetProfile,
  PetType,
  RosterTask,
  ShiftCheckIn,
  SuiteStatus,
} from './src/types.ts';

interface PersistedDb {
  adminPinHash: string;
  state: PawOpsState;
}

const PORT = Number(process.env.PORT) || 3000;
const DATA_DIR = path.resolve(process.cwd(), 'data');
const DB_PATH = path.resolve(DATA_DIR, 'pawops-db.json');
const DIST_DIR = path.resolve(process.cwd(), 'dist');

const VALID_SUITE_STATUSES: SuiteStatus[] = ['Occupied', 'Vacant', 'Cleaning'];
const VALID_CARE_ACTIONS: CareAction[] = ['Fed & Watered', 'Litter Cleaned', 'Play & Check'];
const VALID_CATEGORIES: InventoryCategory[] = [
  'Cat Food',
  'Litter',
  'Grooming',
  'Boarding Gear',
  'Accessories',
];
const VALID_EMPLOYEE_STATUSES: EmployeeStatus[] = ['On Duty', 'On Break', 'Off Shift', 'On Leave'];
const HIERARCHY_TIER_MAP: Record<HierarchyLabel, number> = {
  Director: 1,
  'Store Manager': 2,
  'Shift Lead': 3,
  'Cat Care Specialist': 4,
  'Retail Associate': 5,
};
const VALID_HIERARCHY_LABELS: HierarchyLabel[] = [
  'Director',
  'Store Manager',
  'Shift Lead',
  'Cat Care Specialist',
  'Retail Associate',
];

// In-memory admin sessions & rate limiters (never persisted to browser storage)
const activeAdminSessions = new Map<string, number>();
const ADMIN_SESSION_TTL_MS = 12 * 60 * 60 * 1000;
const pinVerifyFailures = new Map<string, { count: number; resetAt: number }>();
const PIN_MAX_FAILURES = 5;
const PIN_LOCKOUT_MS = 10 * 60 * 1000;

function getClientIp(req: Request): string {
  return req.ip || req.socket?.remoteAddress || 'unknown';
}

function validateEnvAdminPin(): string | null {
  const raw = process.env.ADMIN_PIN;
  if (raw === undefined || raw.trim() === '') return null;
  const trimmed = raw.trim();
  if (!/^\d{4}$/.test(trimmed)) {
    throw new Error('Invalid ADMIN_PIN environment variable: must be exactly 4 digits.');
  }
  return trimmed;
}

const VALIDATED_ENV_PIN = validateEnvAdminPin();

function hashPin(pin: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(pin, salt, 32).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPinHash(pin: string, storedHash: string): boolean {
  const [salt, keyHex] = storedHash.split(':');
  if (!salt || !keyHex) return false;
  const derived = crypto.scryptSync(pin, salt, 32);
  const keyBuf = Buffer.from(keyHex, 'hex');
  if (derived.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derived, keyBuf);
}

function verifyAdminPin(pin: string, db: PersistedDb): boolean {
  if (VALIDATED_ENV_PIN) {
    const a = Buffer.from(pin);
    const b = Buffer.from(VALIDATED_ENV_PIN);
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  }
  return verifyPinHash(pin, db.adminPinHash);
}

function issueAdminToken(): string {
  const token = crypto.randomBytes(32).toString('hex');
  activeAdminSessions.set(token, Date.now() + ADMIN_SESSION_TTL_MS);
  return token;
}

function isValidAdminToken(token: string | undefined): boolean {
  if (!token) return false;
  const expiresAt = activeAdminSessions.get(token);
  if (!expiresAt) return false;
  if (Date.now() > expiresAt) {
    activeAdminSessions.delete(token);
    return false;
  }
  return true;
}

function extractBearerToken(req: Request): string | undefined {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return undefined;
  return header.slice(7).trim();
}

function requireAdmin(req: Request, res: Response, next: NextFunction): void {
  const token = extractBearerToken(req);
  if (!isValidAdminToken(token)) {
    res.status(401).json({ error: 'Manager / Admin mode PIN verification required.' });
    return;
  }
  next();
}

function deriveProxyFields(req: Request): { loggedByManager: boolean; managerName: string } {
  const isManager = isValidAdminToken(extractBearerToken(req));
  const loggedByManager = isManager && Boolean(req.body?.loggedByManager);
  const managerName = loggedByManager ? sanitizeText(req.body?.managerName, 80) : '';
  return { loggedByManager, managerName };
}

// Module-level cached DB with debounced atomic flush (prevents RMW races & corrupt-PIN resets)
let cachedDb: PersistedDb | null = null;
let flushTimer: NodeJS.Timeout | null = null;
let isFlushing = false;
let needsFollowUpFlush = false;

function flushDbSync(db: PersistedDb): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  const tmpPath = `${DB_PATH}.${process.pid}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(db, null, 2), 'utf-8');
  fs.renameSync(tmpPath, DB_PATH);
}

function scheduleFlush(): void {
  if (flushTimer) return;
  flushTimer = setTimeout(() => {
    flushTimer = null;
    if (!cachedDb) return;
    if (isFlushing) {
      needsFollowUpFlush = true;
      return;
    }
    isFlushing = true;
    try {
      flushDbSync(cachedDb);
    } catch (err) {
      console.error('Failed to flush PawOps DB to disk:', err);
    } finally {
      isFlushing = false;
      if (needsFollowUpFlush) {
        needsFollowUpFlush = false;
        scheduleFlush();
      }
    }
  }, 150);
}

function ensureDb(): PersistedDb {
  if (cachedDb) return cachedDb;
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(DB_PATH)) {
    const initialPin = VALIDATED_ENV_PIN || '1234';
    const initialDb: PersistedDb = {
      adminPinHash: hashPin(initialPin),
      state: createInitialSeed(),
    };
    flushDbSync(initialDb);
    cachedDb = initialDb;
    return cachedDb;
  }

  let parsed: PersistedDb;
  try {
    const raw = fs.readFileSync(DB_PATH, 'utf-8');
    parsed = JSON.parse(raw) as PersistedDb;
    if (
      !parsed ||
      typeof parsed.adminPinHash !== 'string' ||
      !parsed.adminPinHash.includes(':') ||
      !parsed.state ||
      !Array.isArray(parsed.state.suites) ||
      !Array.isArray(parsed.state.inventory) ||
      !Array.isArray(parsed.state.roster) ||
      !Array.isArray(parsed.state.handovers) ||
      !Array.isArray(parsed.state.activity)
    ) {
      throw new Error('Invalid PawOps DB structure');
    }
  } catch (err) {
    const backupPath = `${DB_PATH}.corrupt-${Date.now()}`;
    try {
      fs.copyFileSync(DB_PATH, backupPath);
    } catch {
      // Ignore copy failure if unreadable
    }
    throw new Error(
      `Corrupt PawOps DB detected; preserved backup at ${path.basename(backupPath)}. (${
        err instanceof Error ? err.message : 'Parse error'
      })`
    );
  }

  const seed = createInitialSeed();
  let patched = false;
  if (!Array.isArray(parsed.state.employees)) {
    parsed.state.employees = seed.employees;
    patched = true;
  }
  if (!Array.isArray(parsed.state.checkins)) {
    parsed.state.checkins = seed.checkins;
    patched = true;
  }
  if (!Array.isArray(parsed.state.customers)) {
    parsed.state.customers = seed.customers;
    patched = true;
  }
  if (!Array.isArray(parsed.state.pets)) {
    parsed.state.pets = seed.pets;
    patched = true;
  }
  for (const emp of parsed.state.employees) {
    if (typeof emp.photoUrl === 'string' && emp.photoUrl.startsWith('/src/assets/images/emp_')) {
      emp.photoUrl = '';
      patched = true;
    }
  }
  const legacyState = parsed.state as unknown as Record<string, unknown>;
  if ('clientTickets' in legacyState) {
    delete legacyState.clientTickets;
    patched = true;
  }
  cachedDb = parsed;
  if (patched) {
    flushDbSync(cachedDb);
  }
  return cachedDb;
}

function saveDb(db: PersistedDb): void {
  cachedDb = db;
  scheduleFlush();
}

function shortUuid(): string {
  return crypto.randomUUID().replace(/-/g, '').slice(0, 12);
}

function sanitizeText(value: unknown, maxLength = 300): string {
  if (typeof value !== 'string') return '';
  return value
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\u2028\u2029]/g, '')
    .trim()
    .slice(0, maxLength);
}

function sanitizeStaffName(value: unknown): string {
  const cleaned = sanitizeText(value, 40);
  return cleaned || 'Unattributed Staff';
}

function sanitizeImageUrl(value: unknown): string {
  if (typeof value !== 'string' || !value.trim()) return '';
  const trimmed = value.trim();
  if (/^\/src\/assets\/images\/[\w-]+\.(jpe?g|png|webp)$/.test(trimmed)) {
    return trimmed;
  }
  if (/^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(trimmed)) {
    if (trimmed.length <= 250_000) {
      return trimmed;
    }
  }
  return '';
}

function isValidEmailFormat(email: string): boolean {
  return /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email);
}

function resolveEventIso(raw: unknown, fallbackIso: string): string {
  if (typeof raw !== 'string' || !raw.trim()) return fallbackIso;
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return fallbackIso;
  const nowMs = Date.now();
  const thirtyDaysMs = 30 * 24 * 60 * 60 * 1000;
  // Preserve flexible manager backdating up to 30 days while rejecting future dates (> 5m)
  if (d.getTime() > nowMs + 5 * 60 * 1000) return fallbackIso;
  if (d.getTime() < nowMs - thirtyDaysMs) return fallbackIso;
  return d.toISOString();
}

function pushActivity(
  state: PawOpsState,
  type: ActivityEntry['type'],
  message: string,
  staff: string
): void {
  const entry: ActivityEntry = {
    id: `ACT-${shortUuid()}`,
    type,
    message,
    staff,
    timestamp: new Date().toISOString(),
  };
  state.activity = [entry, ...(state.activity || [])].slice(0, 500);
}

const app = express();
app.set('trust proxy', 1);
app.use(express.json({ limit: '2mb' }));

// --- HEALTH & STATE ROUTES ---
app.get('/api/state', (_req: Request, res: Response) => {
  const db = ensureDb();
  res.json(db.state);
});

// --- ADMIN PIN AUTH ROUTES ---
app.post('/api/admin/verify', (req: Request, res: Response) => {
  const ip = getClientIp(req);
  const now = Date.now();
  const limitEntry = pinVerifyFailures.get(ip);
  if (limitEntry && now < limitEntry.resetAt && limitEntry.count >= PIN_MAX_FAILURES) {
    const retryAfter = Math.max(1, Math.ceil((limitEntry.resetAt - now) / 1000));
    res.setHeader('Retry-After', String(retryAfter));
    res.status(429).json({
      error: `Too many failed PIN attempts. Try again in ${Math.ceil(retryAfter / 60)} minute(s).`,
    });
    return;
  }

  const pin = typeof req.body?.pin === 'string' ? req.body.pin.trim() : '';
  if (!/^\d{4}$/.test(pin)) {
    res.status(400).json({ error: 'PIN must be exactly 4 digits.' });
    return;
  }
  const db = ensureDb();
  if (!verifyAdminPin(pin, db)) {
    const current =
      limitEntry && now < limitEntry.resetAt
        ? { count: limitEntry.count + 1, resetAt: limitEntry.resetAt }
        : { count: 1, resetAt: now + PIN_LOCKOUT_MS };
    pinVerifyFailures.set(ip, current);
    res.status(401).json({ error: 'Incorrect PIN. Default PIN is 1234.' });
    return;
  }

  pinVerifyFailures.delete(ip);
  const token = issueAdminToken();
  res.json({ token, isAdmin: true });
});

app.post('/api/admin/logout', (req: Request, res: Response) => {
  const token = extractBearerToken(req);
  if (!token || !activeAdminSessions.has(token)) {
    res.status(404).json({ ok: false, error: 'No active admin session.' });
    return;
  }
  activeAdminSessions.delete(token);
  res.json({ ok: true });
});

app.post('/api/admin/pin', requireAdmin, (req: Request, res: Response) => {
  const newPin = typeof req.body?.newPin === 'string' ? req.body.newPin.trim() : '';
  if (!/^\d{4}$/.test(newPin)) {
    res.status(400).json({ error: 'New PIN must be exactly 4 digits.' });
    return;
  }
  const db = ensureDb();
  db.adminPinHash = hashPin(newPin);
  activeAdminSessions.clear();
  const nextToken = issueAdminToken();
  saveDb(db);
  res.json({ ok: true, token: nextToken });
});

// --- SUITE ROUTES ---
app.post('/api/suites', requireAdmin, (req: Request, res: Response) => {
  const name = sanitizeText(req.body?.name, 80);
  if (!name) {
    res.status(400).json({ error: 'Suite name is required.' });
    return;
  }
  const staff = sanitizeStaffName(req.body?.staff);
  const statusInput = req.body?.status as SuiteStatus | undefined;
  if (statusInput !== undefined && !VALID_SUITE_STATUSES.includes(statusInput)) {
    res.status(400).json({ error: 'Invalid suite status.' });
    return;
  }
  const status: SuiteStatus = statusInput ?? 'Vacant';
  const guestCat = sanitizeText(req.body?.guestCat, 80);
  const parentEmail = sanitizeText(req.body?.parentEmail, 160);
  if (parentEmail && !isValidEmailFormat(parentEmail)) {
    res.status(400).json({ error: 'Invalid pet-parent email address.' });
    return;
  }
  const careInstructions = sanitizeText(req.body?.careInstructions, 320);

  const db = ensureDb();
  const newSuite: CatSuite = {
    id: `S-${shortUuid()}`,
    name,
    status,
    guestCat,
    parentEmail,
    careInstructions,
    lastCheckAt: new Date().toISOString(),
    lastAction: 'Suite Ready',
    photoUrl: '',
    aiReport: '',
    logs: [],
  };

  db.state.suites.push(newSuite);
  pushActivity(db.state, 'suite', `Added boarding suite ${newSuite.name}`, staff);
  saveDb(db);
  res.status(201).json({ suite: newSuite, state: db.state });
});

app.patch('/api/suites/:id', (req: Request, res: Response) => {
  const db = ensureDb();
  const suite = db.state.suites.find((s) => s.id === req.params.id);
  if (!suite) {
    res.status(404).json({ error: 'Suite not found.' });
    return;
  }

  const staff = sanitizeStaffName(req.body?.staff);

  if (req.body?.parentEmail !== undefined) {
    const nextEmail = sanitizeText(req.body.parentEmail, 160);
    if (nextEmail && !isValidEmailFormat(nextEmail)) {
      res.status(400).json({ error: 'Invalid pet-parent email address.' });
      return;
    }
    if (nextEmail !== (suite.parentEmail || '')) {
      suite.parentEmail = nextEmail;
      pushActivity(
        db.state,
        'suite',
        `Updated pet-parent email for ${suite.name} (${nextEmail ? 'set' : 'cleared'})`,
        staff
      );
    }
  }

  if (req.body?.status !== undefined && VALID_SUITE_STATUSES.includes(req.body.status)) {
    suite.status = req.body.status;
  }
  if (req.body?.guestCat !== undefined) {
    suite.guestCat = sanitizeText(req.body.guestCat, 80);
  }
  if (req.body?.careInstructions !== undefined) {
    suite.careInstructions = sanitizeText(req.body.careInstructions, 360);
  }
  if (req.body?.photoUrl !== undefined) {
    const safeUrl = sanitizeImageUrl(req.body.photoUrl);
    if (safeUrl || req.body.photoUrl === '') {
      suite.photoUrl = safeUrl;
    } else {
      res.status(400).json({ error: 'Invalid photo format or size exceeds 250 KB.' });
      return;
    }
  }

  pushActivity(db.state, 'suite', `Updated ${suite.name} (${suite.status})`, staff);
  saveDb(db);
  res.json({ suite, state: db.state });
});

app.post('/api/suites/:id/care', (req: Request, res: Response) => {
  const action = req.body?.action as CareAction;
  if (!VALID_CARE_ACTIONS.includes(action)) {
    res.status(400).json({ error: 'Invalid care action.' });
    return;
  }
  const staff = sanitizeStaffName(req.body?.staff);
  const { loggedByManager, managerName } = deriveProxyFields(req);
  const db = ensureDb();
  const suite = db.state.suites.find((s) => s.id === req.params.id);
  if (!suite) {
    res.status(404).json({ error: 'Suite not found.' });
    return;
  }

  const recordedAt = new Date().toISOString();
  const occurredAt = resolveEventIso(req.body?.occurredAt, recordedAt);
  suite.lastCheckAt = occurredAt;
  suite.lastAction = action;
  suite.logs = [
    {
      id: `log-${shortUuid()}`,
      action,
      staff,
      timestamp: occurredAt,
      occurredAt,
      recordedAt,
      loggedByManager,
      managerName,
    },
    ...(suite.logs || []),
  ].slice(0, 20);

  pushActivity(
    db.state,
    'suite',
    `Logged ${action} for ${suite.name}${loggedByManager ? ' (Logged by Manager)' : ''}`,
    staff
  );
  saveDb(db);
  res.json({ suite, state: db.state });
});

app.delete('/api/suites/:id', requireAdmin, (req: Request, res: Response) => {
  const db = ensureDb();
  const suite = db.state.suites.find((s) => s.id === req.params.id);
  if (!suite) {
    res.status(404).json({ error: 'Suite not found.' });
    return;
  }
  const staff = sanitizeStaffName(req.body?.staff);
  db.state.suites = db.state.suites.filter((s) => s.id !== req.params.id);
  pushActivity(db.state, 'suite', `Removed ${suite.name}`, staff);
  saveDb(db);
  res.json({ state: db.state });
});

// --- INVENTORY ROUTES ---
app.post('/api/inventory', (req: Request, res: Response) => {
  const name = sanitizeText(req.body?.name, 100);
  if (!name) {
    res.status(400).json({ error: 'Product name is required.' });
    return;
  }
  const category = VALID_CATEGORIES.includes(req.body?.category)
    ? (req.body.category as InventoryCategory)
    : 'Accessories';
  const stock = Math.max(0, Math.min(9999, Math.floor(Number(req.body?.stock) || 0)));
  const minThreshold = Math.max(1, Math.min(999, Math.floor(Number(req.body?.minThreshold) || 3)));
  const photoUrl = sanitizeImageUrl(req.body?.photoUrl);
  const staff = sanitizeStaffName(req.body?.staff);

  const db = ensureDb();
  const newItem: InventoryItem = {
    id: `SKU-${shortUuid()}`,
    name,
    category,
    stock,
    minThreshold,
    photoUrl,
    verifiedAt: new Date().toISOString(),
  };

  db.state.inventory = [newItem, ...db.state.inventory];
  pushActivity(db.state, 'inventory', `Added SKU ${newItem.name} (${newItem.stock} units)`, staff);
  saveDb(db);
  res.status(201).json({ item: newItem, state: db.state });
});

app.patch('/api/inventory/:id/stock', (req: Request, res: Response) => {
  const delta = Math.floor(Number(req.body?.delta) || 0);
  if (!delta || Math.abs(delta) > 500) {
    res.status(400).json({ error: 'Valid stock adjustment delta (±1 to ±500) is required.' });
    return;
  }
  const staff = sanitizeStaffName(req.body?.staff);
  const db = ensureDb();
  const item = db.state.inventory.find((i) => i.id === req.params.id);
  if (!item) {
    res.status(404).json({ error: 'Inventory SKU not found.' });
    return;
  }

  item.stock = Math.max(0, Math.min(10000, item.stock + delta));
  const verb = delta > 0 ? `Restocked +${delta}` : `Deducted ${Math.abs(delta)}`;
  pushActivity(db.state, 'inventory', `${verb} ${item.name} (Now: ${item.stock})`, staff);
  saveDb(db);
  res.json({ item, state: db.state });
});

app.post('/api/inventory/:id/verify', (req: Request, res: Response) => {
  const staff = sanitizeStaffName(req.body?.staff);
  const db = ensureDb();
  const item = db.state.inventory.find((i) => i.id === req.params.id);
  if (!item) {
    res.status(404).json({ error: 'Inventory SKU not found.' });
    return;
  }
  item.verifiedAt = new Date().toISOString();
  pushActivity(db.state, 'inventory', `Verified shelf count for ${item.name} (${item.stock} units)`, staff);
  saveDb(db);
  res.json({ item, state: db.state });
});

app.patch('/api/inventory/:id/photo', (req: Request, res: Response) => {
  const photoUrl = sanitizeImageUrl(req.body?.photoUrl);
  if (!photoUrl) {
    res.status(400).json({ error: 'Valid image (<= 250 KB) is required.' });
    return;
  }
  const staff = sanitizeStaffName(req.body?.staff);
  const db = ensureDb();
  const item = db.state.inventory.find((i) => i.id === req.params.id);
  if (!item) {
    res.status(404).json({ error: 'Inventory SKU not found.' });
    return;
  }
  item.photoUrl = photoUrl;
  pushActivity(db.state, 'inventory', `Updated product photo for ${item.name}`, staff);
  saveDb(db);
  res.json({ item, state: db.state });
});

app.patch('/api/inventory/:id/threshold', requireAdmin, (req: Request, res: Response) => {
  const minThreshold = Math.max(1, Math.min(999, Math.floor(Number(req.body?.minThreshold) || 1)));
  const staff = sanitizeStaffName(req.body?.staff);
  const db = ensureDb();
  const item = db.state.inventory.find((i) => i.id === req.params.id);
  if (!item) {
    res.status(404).json({ error: 'Inventory SKU not found.' });
    return;
  }
  item.minThreshold = minThreshold;
  pushActivity(db.state, 'inventory', `Set reorder threshold for ${item.name} to ${minThreshold}`, staff);
  saveDb(db);
  res.json({ item, state: db.state });
});

app.delete('/api/inventory/:id', requireAdmin, (req: Request, res: Response) => {
  const db = ensureDb();
  const item = db.state.inventory.find((i) => i.id === req.params.id);
  if (!item) {
    res.status(404).json({ error: 'Inventory SKU not found.' });
    return;
  }
  const staff = sanitizeStaffName(req.body?.staff);
  db.state.inventory = db.state.inventory.filter((i) => i.id !== req.params.id);
  pushActivity(db.state, 'inventory', `Deleted SKU ${item.name}`, staff);
  saveDb(db);
  res.json({ state: db.state });
});

// --- ROSTER & HANDOVER ROUTES ---
app.post('/api/roster', requireAdmin, (req: Request, res: Response) => {
  const title = sanitizeText(req.body?.title, 140);
  if (!title) {
    res.status(400).json({ error: 'Task title is required.' });
    return;
  }
  const assignedTo = sanitizeStaffName(req.body?.assignedTo);
  const staff = sanitizeStaffName(req.body?.staff);

  const nowLocal = new Date();
  const defaultLocalDate = `${nowLocal.getFullYear()}-${String(nowLocal.getMonth() + 1).padStart(
    2,
    '0'
  )}-${String(nowLocal.getDate()).padStart(2, '0')}`;
  const date = typeof req.body?.date === 'string' && req.body.date.trim()
    ? req.body.date.trim()
    : defaultLocalDate;
  const dueTime = typeof req.body?.dueTime === 'string' && req.body.dueTime.trim()
    ? req.body.dueTime.trim()
    : '18:00';

  const dateMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  const timeMatch = /^(\d{2}):(\d{2})$/.exec(dueTime);
  if (!dateMatch || !timeMatch) {
    res.status(400).json({ error: 'Valid YYYY-MM-DD date and HH:MM due time are required.' });
    return;
  }

  const yr = Number(dateMatch[1]);
  const mo = Number(dateMatch[2]);
  const dy = Number(dateMatch[3]);
  const hr = Number(timeMatch[1]);
  const mn = Number(timeMatch[2]);

  if (hr < 0 || hr > 23 || mn < 0 || mn > 59) {
    res.status(400).json({ error: 'Invalid due time (must be 00:00–23:59).' });
    return;
  }

  const dueDateObj = new Date(yr, mo - 1, dy, hr, mn, 0, 0);
  if (
    Number.isNaN(dueDateObj.getTime()) ||
    dueDateObj.getFullYear() !== yr ||
    dueDateObj.getMonth() !== mo - 1 ||
    dueDateObj.getDate() !== dy
  ) {
    res.status(400).json({ error: 'Invalid calendar date.' });
    return;
  }
  const dueIso = dueDateObj.toISOString();

  const db = ensureDb();
  const newTask: RosterTask = {
    id: `TSK-${shortUuid()}`,
    title,
    assignedTo,
    date,
    dueTime,
    dueIso,
    completed: false,
    completedAt: null,
    occurredAt: null,
    recordedAt: null,
    completedBy: '',
    loggedByManager: false,
  };
  db.state.roster = [newTask, ...db.state.roster];
  pushActivity(db.state, 'roster', `Assigned "${newTask.title}" to ${assignedTo}`, staff);
  saveDb(db);
  res.status(201).json({ task: newTask, state: db.state });
});

app.patch('/api/roster/:id/toggle', (req: Request, res: Response) => {
  const staff = sanitizeStaffName(req.body?.staff);
  const { loggedByManager } = deriveProxyFields(req);
  const isManager = isValidAdminToken(extractBearerToken(req));
  const db = ensureDb();
  const task = db.state.roster.find((t) => t.id === req.params.id);
  if (!task) {
    res.status(404).json({ error: 'Roster task not found.' });
    return;
  }
  const nextCompleted =
    typeof req.body?.completed === 'boolean' ? req.body.completed : !task.completed;

  if (
    task.completed &&
    !nextCompleted &&
    task.completedBy &&
    task.completedBy.toLowerCase() !== staff.toLowerCase() &&
    !isManager
  ) {
    res.status(403).json({
      error: `Only ${task.completedBy} or a Manager can reopen this completed task.`,
    });
    return;
  }

  const recordedAt = new Date().toISOString();
  const occurredAt = resolveEventIso(req.body?.occurredAt, recordedAt);

  task.completed = nextCompleted;
  task.completedAt = nextCompleted ? occurredAt : null;
  task.occurredAt = nextCompleted ? occurredAt : null;
  task.recordedAt = nextCompleted ? recordedAt : null;
  task.completedBy = nextCompleted ? staff : '';
  task.loggedByManager = nextCompleted ? loggedByManager : false;

  pushActivity(
    db.state,
    'roster',
    `${task.completed ? 'Completed' : 'Reopened'} task: ${task.title}${
      task.completed && loggedByManager ? ' (Logged by Manager)' : ''
    }`,
    staff
  );
  saveDb(db);
  res.json({ task, state: db.state });
});

app.post('/api/handovers', (req: Request, res: Response) => {
  const notes = sanitizeText(req.body?.notes, 600);
  if (!notes) {
    res.status(400).json({ error: 'Handover notes cannot be empty.' });
    return;
  }
  const staff = sanitizeStaffName(req.body?.staff);
  const db = ensureDb();
  const entry = {
    id: `HO-${shortUuid()}`,
    staff,
    notes,
    timestamp: new Date().toISOString(),
  };
  db.state.handovers = [entry, ...(db.state.handovers || [])].slice(0, 500);
  pushActivity(db.state, 'handover', `Logged shift handover: "${notes.slice(0, 68)}"`, staff);
  saveDb(db);
  res.status(201).json({ handover: entry, state: db.state });
});

// --- EMPLOYEE HIERARCHY & STATUS CARD ROUTES ---
app.post('/api/employees', requireAdmin, (req: Request, res: Response) => {
  const name = sanitizeText(req.body?.name, 80);
  const roleTitle = sanitizeText(req.body?.roleTitle, 80);
  if (!name || !roleTitle) {
    res.status(400).json({ error: 'Employee name and role title are required.' });
    return;
  }
  const hierarchyLabel = VALID_HIERARCHY_LABELS.includes(req.body?.hierarchyLabel)
    ? (req.body.hierarchyLabel as HierarchyLabel)
    : 'Cat Care Specialist';
  const status = VALID_EMPLOYEE_STATUSES.includes(req.body?.status)
    ? (req.body.status as EmployeeStatus)
    : 'On Duty';
  const reportsTo = sanitizeText(req.body?.reportsTo, 80);
  const statusNote = sanitizeText(req.body?.statusNote, 160);
  const photoUrl = sanitizeImageUrl(req.body?.photoUrl);
  const staff = sanitizeStaffName(req.body?.staff);

  const db = ensureDb();
  const newEmployee: EmployeeCard = {
    id: `EMP-${shortUuid()}`,
    name,
    roleTitle,
    hierarchyTier: HIERARCHY_TIER_MAP[hierarchyLabel],
    hierarchyLabel,
    reportsTo,
    status,
    statusNote,
    photoUrl,
  };
  db.state.employees = [...db.state.employees, newEmployee].sort(
    (a, b) => a.hierarchyTier - b.hierarchyTier
  );
  pushActivity(db.state, 'employee', `Added team member ${name} (${hierarchyLabel})`, staff);
  saveDb(db);
  res.status(201).json({ employee: newEmployee, state: db.state });
});

app.patch('/api/employees/:id', (req: Request, res: Response) => {
  const db = ensureDb();
  const emp = db.state.employees.find((e) => e.id === req.params.id);
  if (!emp) {
    res.status(404).json({ error: 'Employee card not found.' });
    return;
  }
  const staff = sanitizeStaffName(req.body?.staff);
  const isManager = isValidAdminToken(extractBearerToken(req));

  if (req.body?.name !== undefined) {
    const cleaned = sanitizeText(req.body.name, 80);
    if (!cleaned) {
      res.status(400).json({ error: 'Employee name cannot be empty.' });
      return;
    }
    if (cleaned !== emp.name && !isManager) {
      res.status(401).json({ error: 'Manager PIN required to edit employee name.' });
      return;
    }
    emp.name = cleaned;
  }

  if (req.body?.roleTitle !== undefined) {
    const cleaned = sanitizeText(req.body.roleTitle, 80);
    if (!cleaned) {
      res.status(400).json({ error: 'Role title cannot be empty.' });
      return;
    }
    if (cleaned !== emp.roleTitle && !isManager) {
      res.status(401).json({ error: 'Manager PIN required to edit role title.' });
      return;
    }
    emp.roleTitle = cleaned;
  }

  if (req.body?.hierarchyLabel !== undefined) {
    if (!VALID_HIERARCHY_LABELS.includes(req.body.hierarchyLabel)) {
      res.status(400).json({ error: 'Invalid hierarchy label.' });
      return;
    }
    if (req.body.hierarchyLabel !== emp.hierarchyLabel && !isManager) {
      res.status(401).json({ error: 'Manager PIN required to change hierarchy tier.' });
      return;
    }
    emp.hierarchyLabel = req.body.hierarchyLabel as HierarchyLabel;
    emp.hierarchyTier = HIERARCHY_TIER_MAP[emp.hierarchyLabel];
  }

  if (req.body?.hierarchyTier !== undefined) {
    const numericTier = Math.round(Number(req.body.hierarchyTier));
    if (numericTier !== emp.hierarchyTier && !isManager) {
      res.status(401).json({ error: 'Manager PIN required to change hierarchy tier.' });
      return;
    }
  }

  if (req.body?.reportsTo !== undefined) {
    const cleaned = sanitizeText(req.body.reportsTo, 80);
    if (cleaned !== emp.reportsTo && !isManager) {
      res.status(401).json({ error: 'Manager PIN required to edit reporting line.' });
      return;
    }
    emp.reportsTo = cleaned;
  }

  if (req.body?.status !== undefined && VALID_EMPLOYEE_STATUSES.includes(req.body.status)) {
    emp.status = req.body.status as EmployeeStatus;
  }
  if (req.body?.statusNote !== undefined) {
    emp.statusNote = sanitizeText(req.body.statusNote, 160);
  }
  if (req.body?.photoUrl !== undefined) {
    const safeUrl = sanitizeImageUrl(req.body.photoUrl);
    if (safeUrl || req.body.photoUrl === '') {
      emp.photoUrl = safeUrl;
    } else {
      res.status(400).json({ error: 'Invalid photo format or size exceeds 250 KB.' });
      return;
    }
  }

  db.state.employees.sort((a, b) => a.hierarchyTier - b.hierarchyTier);
  pushActivity(db.state, 'employee', `Updated ${emp.name} (${emp.hierarchyLabel} · ${emp.status})`, staff);
  saveDb(db);
  res.json({ employee: emp, state: db.state });
});

app.delete('/api/employees/:id', requireAdmin, (req: Request, res: Response) => {
  const db = ensureDb();
  const emp = db.state.employees.find((e) => e.id === req.params.id);
  if (!emp) {
    res.status(404).json({ error: 'Employee card not found.' });
    return;
  }
  const staff = sanitizeStaffName(req.body?.staff);
  db.state.employees = db.state.employees.filter((e) => e.id !== req.params.id);
  pushActivity(db.state, 'employee', `Removed employee card for ${emp.name}`, staff);
  saveDb(db);
  res.json({ state: db.state });
});

// --- DAILY STAFF SHIFT CHECK-IN ROUTES ---
app.post('/api/checkins/clock-in', (req: Request, res: Response) => {
  const staffName = sanitizeStaffName(req.body?.staffName || req.body?.staff);
  const startNote = sanitizeText(req.body?.startNote, 240);
  const { loggedByManager, managerName } = deriveProxyFields(req);

  const recordedAt = new Date().toISOString();
  const occurredAt = resolveEventIso(req.body?.occurredAt, recordedAt);
  const clientDate = typeof req.body?.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.body.date)
    ? req.body.date
    : occurredAt.slice(0, 10);

  const db = ensureDb();
  const existingOpen = db.state.checkins.find(
    (c) =>
      c.staffName.toLowerCase() === staffName.toLowerCase() &&
      c.date === clientDate &&
      c.status === 'Clocked In'
  );
  if (existingOpen) {
    res.json({ alreadyClockedIn: true, checkIn: existingOpen, state: db.state });
    return;
  }

  const checkIn: ShiftCheckIn = {
    id: `CHK-${shortUuid()}`,
    staffName,
    date: clientDate,
    status: 'Clocked In',
    clockInAt: occurredAt,
    clockOutAt: '',
    startNote,
    occurredAt,
    recordedAt,
    loggedByManager,
    managerName,
  };
  db.state.checkins = [checkIn, ...db.state.checkins].slice(0, 500);

  const matchedEmp = db.state.employees.find((e) => e.name.toLowerCase() === staffName.toLowerCase());
  if (matchedEmp) {
    matchedEmp.status = 'On Duty';
    if (startNote) matchedEmp.statusNote = startNote.slice(0, 160);
  }

  pushActivity(
    db.state,
    'roster',
    `${staffName} clocked in for shift${loggedByManager ? ' (Logged by Manager)' : ''}${
      startNote ? `: "${startNote.slice(0, 60)}"` : ''
    }`,
    loggedByManager && managerName ? managerName : staffName
  );
  saveDb(db);
  res.status(201).json({ checkIn, state: db.state });
});

app.patch('/api/checkins/:id/clock-out', (req: Request, res: Response) => {
  const db = ensureDb();
  const entry = db.state.checkins.find((c) => c.id === req.params.id);
  if (!entry) {
    res.status(404).json({ error: 'Shift check-in record not found.' });
    return;
  }
  if (entry.status !== 'Clocked In') {
    res.status(400).json({ error: 'Shift is already clocked out.' });
    return;
  }

  const { loggedByManager, managerName } = deriveProxyFields(req);
  const recordedAt = new Date().toISOString();
  const occurredAt = resolveEventIso(req.body?.occurredAt, recordedAt);

  if (new Date(occurredAt).getTime() < new Date(entry.clockInAt).getTime()) {
    res.status(400).json({ error: 'Clock-out time cannot be earlier than clock-in time.' });
    return;
  }

  entry.status = 'Clocked Out';
  entry.clockOutAt = occurredAt;
  entry.occurredAt = occurredAt;
  entry.recordedAt = recordedAt;
  if (loggedByManager) {
    entry.loggedByManager = true;
    entry.managerName = managerName;
  }

  const matchedEmp = db.state.employees.find(
    (e) => e.name.toLowerCase() === entry.staffName.toLowerCase()
  );
  if (matchedEmp) {
    matchedEmp.status = 'Off Shift';
  }

  pushActivity(
    db.state,
    'roster',
    `${entry.staffName} clocked out${loggedByManager ? ' (Logged by Manager)' : ''}`,
    loggedByManager && managerName ? managerName : entry.staffName
  );
  saveDb(db);
  res.json({ checkIn: entry, state: db.state });
});

// --- CODE & LOGIC SOURCE BUNDLE FOR GOOGLE DRIVE BACKUP & TXT DOWNLOAD ---
function buildSourceBundle() {
  const rootDir = process.cwd();
  const rootFiles = [
    'server.ts',
    'index.html',
    'package.json',
    'tsconfig.json',
    'vite.config.ts',
    'metadata.json',
    'firestore.rules',
    'firebase-blueprint.json',
    'eslint.config.js',
  ];
  const allowedExt = new Set(['.ts', '.tsx', '.css', '.html', '.json', '.rules', '.js']);
  const files: Array<{ path: string; content: string; mimeType: string }> = [];

  const addFileIfSafe = (relPath: string) => {
    const full = path.resolve(rootDir, relPath);
    if (!full.startsWith(rootDir) || !fs.existsSync(full)) return;
    const stat = fs.statSync(full);
    if (!stat.isFile() || stat.size > 512_000) return;
    const ext = path.extname(relPath);
    if (!allowedExt.has(ext)) return;
    const mimeType =
      ext === '.json'
        ? 'application/json'
        : ext === '.html'
          ? 'text/html'
          : ext === '.css'
            ? 'text/css'
            : 'text/plain';
    files.push({
      path: relPath.replace(/\\/g, '/'),
      content: fs.readFileSync(full, 'utf-8'),
      mimeType,
    });
  };

  const walkDir = (relDir: string) => {
    const fullDir = path.resolve(rootDir, relDir);
    if (!fs.existsSync(fullDir)) return;
    for (const entry of fs.readdirSync(fullDir, { withFileTypes: true })) {
      const rel = path.join(relDir, entry.name);
      if (entry.isDirectory()) {
        if (entry.name === 'assets' || entry.name === 'node_modules' || entry.name === 'dist') continue;
        walkDir(rel);
      } else {
        addFileIfSafe(rel);
      }
    }
  };

  for (const f of rootFiles) addFileIfSafe(f);
  walkDir('server');
  walkDir('src');

  return {
    projectName: 'PawOps — Pet Retail & Cat Boarding OS',
    exportedAt: new Date().toISOString(),
    fileCount: files.length,
    files,
  };
}

// --- CUSTOMER DATABASE & PET COLLECTOR CARD ROUTES ---
const VALID_PET_TYPES: PetType[] = ['Dog', 'Cat'];

function nextCustomerId(customers: CustomerProfile[]): string {
  let maxNum = 1000;
  for (const c of customers) {
    const match = /^PAW-(\d+)$/i.exec(c.id || '');
    if (match) {
      const n = Number(match[1]);
      if (Number.isFinite(n) && n > maxNum) maxNum = n;
    }
  }
  return `PAW-${maxNum + 1}`;
}

function sanitizeDateYmd(value: unknown): string {
  if (typeof value !== 'string') return '';
  const trimmed = value.trim();
  return /^\d{4}-\d{2}-\d{2}$/.test(trimmed) ? trimmed : '';
}

app.post('/api/customers', requireAdmin, (req: Request, res: Response) => {
  const name = sanitizeText(req.body?.name, 80);
  if (!name) {
    res.status(400).json({ error: 'Customer full name is required.' });
    return;
  }
  const phone = sanitizeText(req.body?.phone, 32);
  const email = sanitizeText(req.body?.email, 160);
  if (email && !isValidEmailFormat(email)) {
    res.status(400).json({ error: 'Please provide a valid email address.' });
    return;
  }
  const visitCountRaw = Number(req.body?.visitCount ?? 1);
  const visitCount = Number.isFinite(visitCountRaw)
    ? Math.max(0, Math.min(10000, Math.round(visitCountRaw)))
    : 1;
  const emergencyVetName = sanitizeText(req.body?.emergencyVetName, 120);
  const emergencyVetPhone = sanitizeText(req.body?.emergencyVetPhone, 32);
  const notes = sanitizeText(req.body?.notes, 400);
  const staff = sanitizeStaffName(req.body?.staff);
  const nowIso = new Date().toISOString();

  const db = ensureDb();
  const id = nextCustomerId(db.state.customers);
  const customer: CustomerProfile = {
    id,
    name,
    phone,
    email,
    visitCount,
    lastVisitAt: visitCount > 0 ? nowIso : '',
    emergencyVetName,
    emergencyVetPhone,
    notes,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
  db.state.customers = [customer, ...db.state.customers];

  let createdPet: PetProfile | null = null;
  if (req.body?.initialPet && typeof req.body.initialPet === 'object') {
    const p = req.body.initialPet as Record<string, unknown>;
    const petName = sanitizeText(p.name, 80);
    const breed = sanitizeText(p.breed, 80);
    const petType = VALID_PET_TYPES.includes(p.petType as PetType) ? (p.petType as PetType) : 'Dog';
    if (petName && breed) {
      createdPet = {
        id: `PET-${shortUuid()}`,
        customerId: id,
        petType,
        name: petName,
        breed,
        ageLabel: sanitizeText(p.ageLabel, 40),
        weightKg: sanitizeText(p.weightKg, 20),
        behaviour: sanitizeText(p.behaviour, 240),
        medicalCondition: sanitizeText(p.medicalCondition, 300),
        vaccinationName: sanitizeText(p.vaccinationName, 100),
        vaccinationDueDate: sanitizeDateYmd(p.vaccinationDueDate),
        photoUrl: sanitizeImageUrl(p.photoUrl),
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      db.state.pets = [createdPet, ...db.state.pets];
    }
  }

  pushActivity(
    db.state,
    'clients',
    `Registered customer ${id} (${name})${createdPet ? ` with ${createdPet.petType} ${createdPet.name}` : ''}`,
    staff
  );
  saveDb(db);
  res.status(201).json({ customer, pet: createdPet, state: db.state });
});

app.patch('/api/customers/:id', requireAdmin, (req: Request, res: Response) => {
  const db = ensureDb();
  const customer = db.state.customers.find((c) => c.id === req.params.id);
  if (!customer) {
    res.status(404).json({ error: 'Customer record not found.' });
    return;
  }
  if (req.body?.name !== undefined) {
    const clean = sanitizeText(req.body.name, 80);
    if (!clean) {
      res.status(400).json({ error: 'Customer name cannot be empty.' });
      return;
    }
    customer.name = clean;
  }
  if (req.body?.phone !== undefined) customer.phone = sanitizeText(req.body.phone, 32);
  if (req.body?.email !== undefined) {
    const cleanEmail = sanitizeText(req.body.email, 160);
    if (cleanEmail && !isValidEmailFormat(cleanEmail)) {
      res.status(400).json({ error: 'Please provide a valid email address.' });
      return;
    }
    customer.email = cleanEmail;
  }
  if (req.body?.visitCount !== undefined) {
    const n = Number(req.body.visitCount);
    if (Number.isFinite(n)) {
      customer.visitCount = Math.max(0, Math.min(10000, Math.round(n)));
    }
  }
  if (req.body?.emergencyVetName !== undefined) {
    customer.emergencyVetName = sanitizeText(req.body.emergencyVetName, 120);
  }
  if (req.body?.emergencyVetPhone !== undefined) {
    customer.emergencyVetPhone = sanitizeText(req.body.emergencyVetPhone, 32);
  }
  if (req.body?.notes !== undefined) {
    customer.notes = sanitizeText(req.body.notes, 400);
  }
  customer.updatedAt = new Date().toISOString();

  const staff = sanitizeStaffName(req.body?.staff);
  pushActivity(db.state, 'clients', `Updated customer profile ${customer.id} (${customer.name})`, staff);
  saveDb(db);
  res.json({ customer, state: db.state });
});

app.delete('/api/customers/:id', requireAdmin, (req: Request, res: Response) => {
  const db = ensureDb();
  const customer = db.state.customers.find((c) => c.id === req.params.id);
  if (!customer) {
    res.status(404).json({ error: 'Customer record not found.' });
    return;
  }
  const removedPets = db.state.pets.filter((p) => p.customerId === customer.id).length;
  db.state.customers = db.state.customers.filter((c) => c.id !== customer.id);
  db.state.pets = db.state.pets.filter((p) => p.customerId !== customer.id);

  const staff = sanitizeStaffName(req.body?.staff);
  pushActivity(
    db.state,
    'clients',
    `Removed customer ${customer.id} (${customer.name}) and ${removedPets} linked pet card(s)`,
    staff
  );
  saveDb(db);
  res.json({ state: db.state });
});

// Open to all floor staff (no requireAdmin) so anyone can log a visit at check-in
app.post('/api/customers/:id/visit', (req: Request, res: Response) => {
  const db = ensureDb();
  const customer = db.state.customers.find((c) => c.id === req.params.id);
  if (!customer) {
    res.status(404).json({ error: 'Customer record not found.' });
    return;
  }
  if (customer.visitCount >= 10000) {
    res.status(400).json({ error: 'Maximum visit count reached.' });
    return;
  }
  const staff = sanitizeStaffName(req.body?.staff);
  const { loggedByManager, managerName } = deriveProxyFields(req);
  const recordedAt = new Date().toISOString();
  const occurredAt = resolveEventIso(req.body?.occurredAt, recordedAt);

  customer.visitCount += 1;
  customer.lastVisitAt = occurredAt;
  customer.updatedAt = recordedAt;

  pushActivity(
    db.state,
    'clients',
    `Logged Visit #${customer.visitCount} for ${customer.name} (${customer.id})${
      loggedByManager ? ' (Logged by Manager)' : ''
    }`,
    loggedByManager && managerName ? managerName : staff
  );
  saveDb(db);
  res.json({ customer, state: db.state });
});

app.post('/api/pets', requireAdmin, (req: Request, res: Response) => {
  const db = ensureDb();
  const customerId = sanitizeText(req.body?.customerId, 64);
  const owner = db.state.customers.find((c) => c.id === customerId);
  if (!owner) {
    res.status(404).json({ error: 'Parent customer ID not found.' });
    return;
  }
  const name = sanitizeText(req.body?.name, 80);
  const breed = sanitizeText(req.body?.breed, 80);
  if (!name || !breed) {
    res.status(400).json({ error: 'Pet name and breed are required.' });
    return;
  }
  const petType: PetType = VALID_PET_TYPES.includes(req.body?.petType as PetType)
    ? (req.body.petType as PetType)
    : 'Dog';
  const nowIso = new Date().toISOString();
  const pet: PetProfile = {
    id: `PET-${shortUuid()}`,
    customerId: owner.id,
    petType,
    name,
    breed,
    ageLabel: sanitizeText(req.body?.ageLabel, 40),
    weightKg: sanitizeText(req.body?.weightKg, 20),
    behaviour: sanitizeText(req.body?.behaviour, 240),
    medicalCondition: sanitizeText(req.body?.medicalCondition, 300),
    vaccinationName: sanitizeText(req.body?.vaccinationName, 100),
    vaccinationDueDate: sanitizeDateYmd(req.body?.vaccinationDueDate),
    photoUrl: sanitizeImageUrl(req.body?.photoUrl),
    createdAt: nowIso,
    updatedAt: nowIso,
  };
  db.state.pets = [pet, ...db.state.pets];

  const staff = sanitizeStaffName(req.body?.staff);
  pushActivity(
    db.state,
    'clients',
    `Added ${pet.petType} card for ${pet.name} (${pet.breed}) under ${owner.id}`,
    staff
  );
  saveDb(db);
  res.status(201).json({ pet, state: db.state });
});

app.patch('/api/pets/:id', requireAdmin, (req: Request, res: Response) => {
  const db = ensureDb();
  const pet = db.state.pets.find((p) => p.id === req.params.id);
  if (!pet) {
    res.status(404).json({ error: 'Pet card not found.' });
    return;
  }
  if (req.body?.petType !== undefined && VALID_PET_TYPES.includes(req.body.petType as PetType)) {
    pet.petType = req.body.petType as PetType;
  }
  if (req.body?.name !== undefined) {
    const clean = sanitizeText(req.body.name, 80);
    if (!clean) {
      res.status(400).json({ error: 'Pet name cannot be empty.' });
      return;
    }
    pet.name = clean;
  }
  if (req.body?.breed !== undefined) {
    const clean = sanitizeText(req.body.breed, 80);
    if (!clean) {
      res.status(400).json({ error: 'Pet breed cannot be empty.' });
      return;
    }
    pet.breed = clean;
  }
  if (req.body?.ageLabel !== undefined) pet.ageLabel = sanitizeText(req.body.ageLabel, 40);
  if (req.body?.weightKg !== undefined) pet.weightKg = sanitizeText(req.body.weightKg, 20);
  if (req.body?.behaviour !== undefined) pet.behaviour = sanitizeText(req.body.behaviour, 240);
  if (req.body?.medicalCondition !== undefined) {
    pet.medicalCondition = sanitizeText(req.body.medicalCondition, 300);
  }
  if (req.body?.vaccinationName !== undefined) {
    pet.vaccinationName = sanitizeText(req.body.vaccinationName, 100);
  }
  if (req.body?.vaccinationDueDate !== undefined) {
    pet.vaccinationDueDate = sanitizeDateYmd(req.body.vaccinationDueDate);
  }
  if (req.body?.photoUrl !== undefined) {
    pet.photoUrl = sanitizeImageUrl(req.body.photoUrl);
  }
  pet.updatedAt = new Date().toISOString();

  const staff = sanitizeStaffName(req.body?.staff);
  pushActivity(db.state, 'clients', `Updated pet card ${pet.name} (${pet.customerId})`, staff);
  saveDb(db);
  res.json({ pet, state: db.state });
});

app.delete('/api/pets/:id', requireAdmin, (req: Request, res: Response) => {
  const db = ensureDb();
  const pet = db.state.pets.find((p) => p.id === req.params.id);
  if (!pet) {
    res.status(404).json({ error: 'Pet card not found.' });
    return;
  }
  db.state.pets = db.state.pets.filter((p) => p.id !== pet.id);
  const staff = sanitizeStaffName(req.body?.staff);
  pushActivity(db.state, 'clients', `Removed pet card ${pet.name} (${pet.customerId})`, staff);
  saveDb(db);
  res.json({ state: db.state });
});

app.get('/api/export/source-bundle', requireAdmin, (_req: Request, res: Response) => {
  try {
    res.json(buildSourceBundle());
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to package source bundle.' });
  }
});

app.get('/api/export/all-code.txt', requireAdmin, (_req: Request, res: Response) => {
  try {
    const bundle = buildSourceBundle();
    const header = [
      `PAWOPS — PET RETAIL & CAT BOARDING OS`,
      `COMPLETE SOURCE CODE, LOGIC, BLUEPRINT & FIRESTORE RULES`,
      `Exported: ${bundle.exportedAt} | Files: ${bundle.fileCount}`,
      '',
    ].join('\n');
    const body = bundle.files
      .map((f) => `${'='.repeat(64)}\nFILE: ${f.path}\n${'='.repeat(64)}\n${f.content}\n`)
      .join('\n');
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="pawops-all-code-and-logic.txt"');
    res.send(header + body);
  } catch (err) {
    res.status(500).type('text/plain').send(err instanceof Error ? err.message : 'Failed to package code.');
  }
});

app.get('/api/export/architecture-review.txt', requireAdmin, (_req: Request, res: Response) => {
  try {
    const docPath = path.resolve(process.cwd(), 'docs', 'PAWOPS_ARCHITECTURE_AND_LOGIC_REVIEW.txt');
    if (!fs.existsSync(docPath)) {
      res.status(404).type('text/plain').send('Architecture review document not found.');
      return;
    }
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      'attachment; filename="pawops-architecture-and-logic-review.txt"'
    );
    res.send(fs.readFileSync(docPath, 'utf-8'));
  } catch (err) {
    res.status(500).type('text/plain').send(err instanceof Error ? err.message : 'Failed to read review doc.');
  }
});

app.get('/api/export/core-logic.txt', requireAdmin, (_req: Request, res: Response) => {
  try {
    const corePaths = new Set([
      'server.ts',
      'firestore.rules',
      'firebase-blueprint.json',
      'src/types.ts',
      'src/firebase.ts',
      'src/services/firestoreSync.ts',
      'src/services/googleWorkspace.ts',
      'src/utils/csvExport.ts',
    ]);
    const bundle = buildSourceBundle();
    const coreFiles = bundle.files.filter((f) => corePaths.has(f.path));
    const header = [
      `PAWOPS CORE BACKEND, SECURITY & SYNC LOGIC (UI EXCLUDED FOR LLM REVIEW)`,
      `Exported: ${bundle.exportedAt} | Core Files: ${coreFiles.length}`,
      '',
    ].join('\n');
    const body = coreFiles
      .map((f) => `${'='.repeat(64)}\nFILE: ${f.path}\n${'='.repeat(64)}\n${f.content}\n`)
      .join('\n');
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="pawops-core-logic.txt"');
    res.send(header + body);
  } catch (err) {
    res.status(500).type('text/plain').send(err instanceof Error ? err.message : 'Failed to package core logic.');
  }
});

app.get('/api/export/chunk/:part', requireAdmin, (req: Request, res: Response) => {
  try {
    const part = String(req.params.part || '');
    const bundle = buildSourceBundle();
    const byPath = new Map(bundle.files.map((f) => [f.path, f.content]));
    const serverLines = (byPath.get('server.ts') || '').split('\n');

    const formatSection = (label: string, content: string) =>
      `${'='.repeat(64)}\nFILE: ${label}\n${'='.repeat(64)}\n${content}\n\n`;

    let filename = '';
    let output = '';

    if (part === '1') {
      filename = 'pawops-part1-security-schema.txt';
      output =
        formatSection('firestore.rules', byPath.get('firestore.rules') || '') +
        formatSection('firebase-blueprint.json', byPath.get('firebase-blueprint.json') || '');
    } else if (part === '2') {
      filename = 'pawops-part2-types-workspace-csv.txt';
      output =
        formatSection('src/types.ts', byPath.get('src/types.ts') || '') +
        formatSection('src/firebase.ts', byPath.get('src/firebase.ts') || '') +
        formatSection('src/services/googleWorkspace.ts', byPath.get('src/services/googleWorkspace.ts') || '') +
        formatSection('src/utils/csvExport.ts', byPath.get('src/utils/csvExport.ts') || '');
    } else if (part === '3') {
      filename = 'pawops-part3-firestore-sync.txt';
      output = formatSection('src/services/firestoreSync.ts', byPath.get('src/services/firestoreSync.ts') || '');
    } else if (part === '4') {
      filename = 'pawops-part4-server-auth-crud.txt';
      output = formatSection('server.ts (Part 1: Auth, Suites, Inventory & Roster)', serverLines.slice(0, 720).join('\n'));
    } else if (part === '5') {
      filename = 'pawops-part5-server-team-clients.txt';
      output = formatSection(
        'server.ts (Part 2: Employees, Check-ins, Customers & Pets)',
        serverLines.slice(720).join('\n')
      );
    } else {
      res.status(404).type('text/plain').send('Valid chunk parts are 1, 2, 3, 4, or 5.');
      return;
    }

    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(output);
  } catch (err) {
    res.status(500).type('text/plain').send(err instanceof Error ? err.message : 'Failed to build chunk.');
  }
});

// --- FRONTEND SERVING (Vite dev middleware or static dist) ---
async function startServer(): Promise<void> {
  ensureDb();
  const isProd = process.env.NODE_ENV === 'production' && fs.existsSync(path.join(DIST_DIR, 'index.html'));

  if (isProd) {
    app.use(express.static(DIST_DIR));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(DIST_DIR, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  const server = app.listen(PORT, '0.0.0.0', () => {
    console.log(`PawOps full-stack server listening on http://0.0.0.0:${PORT}`);
  });

  const handleShutdown = () => {
    if (flushTimer) {
      clearTimeout(flushTimer);
      flushTimer = null;
    }
    if (cachedDb) {
      try {
        flushDbSync(cachedDb);
      } catch (err) {
        console.error('Failed to flush DB during shutdown:', err);
      }
    }
    server.close(() => process.exit(0));
  };

  process.once('SIGINT', handleShutdown);
  process.once('SIGTERM', handleShutdown);
}

startServer().catch((err) => {
  console.error('Failed to start PawOps server:', err);
  process.exit(1);
});
