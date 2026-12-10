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
  aiReport?: string;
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
  type: 'suite' | 'inventory' | 'roster' | 'handover' | 'voice' | 'employee' | 'comms' | 'clients';
  message: string;
  staff: string;
  timestamp: string;
  createdAt?: string;
}

export type PetType = 'Dog' | 'Cat';

export interface CustomerProfile {
  id: string;
  ownerId?: string;
  name: string;
  phone: string;
  email: string;
  visitCount: number;
  lastVisitAt: string;
  emergencyVetName: string;
  emergencyVetPhone: string;
  notes: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface PetProfile {
  id: string;
  ownerId?: string;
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
  createdAt?: string;
  updatedAt?: string;
}

export interface PawOpsState {
  suites: CatSuite[];
  inventory: InventoryItem[];
  roster: RosterTask[];
  handovers: HandoverEntry[];
  activity: ActivityEntry[];
  employees: EmployeeCard[];
  checkins: ShiftCheckIn[];
  customers: CustomerProfile[];
  pets: PetProfile[];
}

export type ActiveTab = 'suites' | 'inventory' | 'clients' | 'roster' | 'handover';

export type TaskStatus = 'Upcoming' | 'Due Soon' | 'Overdue' | 'Completed';

export type BackdatePreset = 'now' | '15m' | '30m' | '1h' | '2h' | 'custom';
