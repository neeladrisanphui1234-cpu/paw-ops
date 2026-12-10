export type SuiteStatus = 'Occupied' | 'Vacant' | 'Cleaning';

export type CareAction = 'Fed & Watered' | 'Litter Cleaned' | 'Play & Check';

export type InventoryCategory =
  | 'Cat Food'
  | 'Litter'
  | 'Grooming'
  | 'Boarding Gear'
  | 'Accessories';

export type HierarchyLabel =
  | 'Director'
  | 'Store Manager'
  | 'Shift Lead'
  | 'Cat Care Specialist'
  | 'Retail Associate';

export type EmployeeStatus = 'On Duty' | 'On Break' | 'Off Shift' | 'On Leave';

export interface EmployeeCard {
  id: string;
  name: string;
  roleTitle: string;
  hierarchyTier: number;
  hierarchyLabel: HierarchyLabel;
  reportsTo: string;
  status: EmployeeStatus;
  statusNote: string;
  photoUrl: string;
}

export interface ShiftCheckIn {
  id: string;
  staffName: string;
  date: string;
  status: 'Clocked In' | 'Clocked Out';
  clockInAt: string;
  clockOutAt: string;
  startNote: string;
  occurredAt?: string;
  recordedAt?: string;
  loggedByManager?: boolean;
  managerName?: string;
}

export type SuiteLastAction = CareAction | 'Suite Ready' | 'Suite created' | 'Sanitized' | 'Checked';

export interface SuiteLogEntry {
  id: string;
  action: CareAction;
  staff: string;
  timestamp: string;
  occurredAt?: string;
  recordedAt?: string;
  loggedByManager?: boolean;
  managerName?: string;
}

export interface CatSuite {
  id: string;
  ownerId?: string;
  name: string;
  status: SuiteStatus;
  guestCat: string;
  parentEmail?: string;
  careInstructions: string;
  lastCheckAt: string;
  lastAction: SuiteLastAction;
  photoUrl: string;
  aiReport: string;
  logs: SuiteLogEntry[];
  createdAt?: string;
  updatedAt?: string;
}

export interface InventoryItem {
  id: string;
  ownerId?: string;
  name: string;
  category: InventoryCategory;
  stock: number;
  minThreshold: number;
  photoUrl: string;
  verifiedAt: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface RosterTask {
  id: string;
  ownerId?: string;
  title: string;
  assignedTo: string;
  date: string;
  dueTime: string;
  dueIso: string;
  completed: boolean;
  completedAt: string | null;
  occurredAt: string | null;
  recordedAt: string | null;
  completedBy?: string;
  loggedByManager?: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface HandoverEntry {
  id: string;
  ownerId?: string;
  staff: string;
  notes: string;
  timestamp: string;
  createdAt?: string;
}

export interface ActivityEntry {
  id: string;
  ownerId?: string;
  type: 'suite' | 'inventory' | 'roster' | 'handover' | 'voice' | 'employee' | 'comms';
  message: string;
  staff: string;
  timestamp: string;
  createdAt?: string;
}

export interface ClientTicket {
  id: string;
  ownerId?: string;
  suiteId: string;
  suiteName: string;
  guestCat: string;
  clientEmail: string;
  inquiry: string;
  draftReply: string;
  status: 'Auto-Replied' | 'Human Action Required' | 'Resolved';
  escalationReason: string;
  escalationProbability: number;
  timestamp?: string;
  createdAt: string;
  resolvedAt: string | null;
  handledBy?: string;
  updatedAt?: string;
}

export interface ChatGroundingLink {
  title: string;
  uri: string;
  snippet?: string;
}

export interface ChatMessage {
  id: string;
  ownerId?: string;
  role: 'user' | 'model';
  text: string;
  timestamp: string;
  createdAt?: string;
  groundingLinks?: ChatGroundingLink[];
}

export interface DecisionTriageResult {
  vetEscalation: {
    probability: number;
    confidence: number;
    recommended: boolean;
  };
  assignedTier: {
    choice: string;
    label: string;
    confidence: number;
    probabilities: Record<string, number>;
  };
  urgencyScore: {
    score: number;
    maxScore: number;
    normalized: number;
    confidence: number;
    topLabel: string;
    legend: Record<string, string>;
    probabilities: Record<string, number>;
  };
}

export interface PawOpsState {
  suites: CatSuite[];
  inventory: InventoryItem[];
  roster: RosterTask[];
  handovers: HandoverEntry[];
  activity: ActivityEntry[];
  employees: EmployeeCard[];
  checkins: ShiftCheckIn[];
  clientTickets: ClientTicket[];
}

export interface VoiceOpsResult {
  transcript: string;
  suiteUpdates: Array<{ suiteId: string; action: CareAction }>;
  inventoryDeductions: Array<{ skuId: string; quantity: number }>;
  summary: string;
  hmacSig?: string;
  hmacExp?: number;
}

export type ActiveTab = 'suites' | 'inventory' | 'roster' | 'handover' | 'copilot';

export type TaskStatus = 'Upcoming' | 'Due Soon' | 'Overdue' | 'Completed';

export type BackdatePreset = 'now' | '15m' | '30m' | '1h' | '2h' | 'custom';
