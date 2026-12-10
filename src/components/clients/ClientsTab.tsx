import { useMemo, useState } from 'react';
import {
  Cat,
  CreditCard,
  Dog,
  LayoutGrid,
  List,
  Lock,
  Pencil,
  Phone,
  Plus,
  Search,
  Stethoscope,
  Syringe,
  UserPlus,
  Users,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import type { CustomerProfile, PetProfile } from '../../types';
import {
  getLoyaltyTier,
  getVaccinationStatus,
  hasMedicalAlert,
} from '../../utils/petCardUtils';
import { formatRelativeTime } from '../../utils/timeUtils';
import SkeletonCard from '../ui/SkeletonCard';
import PetCollectorCard from './PetCollectorCard';
import PetCardInspectorModal from './PetCardInspectorModal';
import CustomerEditorSheet from './CustomerEditorSheet';
import PetEditorSheet from './PetEditorSheet';

type FilterMode = 'all' | 'dogs' | 'cats' | 'medical' | 'vax';
type ViewMode = 'cards' | 'directory';

interface ClientsTabProps {
  onRequestAdminPin: () => void;
}

export default function ClientsTab({ onRequestAdminPin }: ClientsTabProps) {
  const { data, loading, isAdmin, incrementCustomerVisit, addToast } = useApp();

  const [search, setSearch] = useState('');
  const [filterMode, setFilterMode] = useState<FilterMode>('all');
  const [viewMode, setViewMode] = useState<ViewMode>('cards');

  const [inspectedPetId, setInspectedPetId] = useState<string | null>(null);
  const [customerSheetOpen, setCustomerSheetOpen] = useState(false);
  const [editingCustomer, setEditingCustomer] = useState<CustomerProfile | null>(null);

  const [petSheetOpen, setPetSheetOpen] = useState(false);
  const [editingPet, setEditingPet] = useState<PetProfile | null>(null);
  const [defaultCustomerId, setDefaultCustomerId] = useState<string | undefined>(undefined);

  const customers = data?.customers || [];
  const pets = data?.pets || [];

  const customerMap = useMemo(() => {
    const map = new Map<string, CustomerProfile>();
    for (const c of customers) map.set(c.id, c);
    return map;
  }, [customers]);

  const petsByCustomer = useMemo(() => {
    const map = new Map<string, PetProfile[]>();
    for (const p of pets) {
      const list = map.get(p.customerId) || [];
      list.push(p);
      map.set(p.customerId, list);
    }
    return map;
  }, [pets]);

  const kpis = useMemo(() => {
    const totalVisits = customers.reduce((sum, c) => sum + (Number(c.visitCount) || 0), 0);
    const vaxAlerts = pets.filter((p) => {
      const st = getVaccinationStatus(p.vaccinationDueDate).status;
      return st === 'Overdue' || st === 'Due Soon';
    }).length;
    const dogCount = pets.filter((p) => p.petType === 'Dog').length;
    const catCount = pets.filter((p) => p.petType === 'Cat').length;
    return { totalVisits, vaxAlerts, dogCount, catCount };
  }, [customers, pets]);

  const normalizedQuery = search.trim().toLowerCase();

  const filteredPets = useMemo(() => {
    return pets.filter((pet) => {
      const owner = customerMap.get(pet.customerId);
      if (!owner) return false;

      if (filterMode === 'dogs' && pet.petType !== 'Dog') return false;
      if (filterMode === 'cats' && pet.petType !== 'Cat') return false;
      if (filterMode === 'medical' && !hasMedicalAlert(pet.medicalCondition)) return false;
      if (filterMode === 'vax') {
        const st = getVaccinationStatus(pet.vaccinationDueDate).status;
        if (st !== 'Overdue' && st !== 'Due Soon') return false;
      }

      if (!normalizedQuery) return true;
      const haystack = [
        owner.id,
        owner.name,
        owner.phone,
        owner.email,
        owner.emergencyVetName,
        pet.name,
        pet.breed,
        pet.petType,
        pet.behaviour,
        pet.medicalCondition,
        pet.vaccinationName,
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(normalizedQuery);
    });
  }, [pets, customerMap, filterMode, normalizedQuery]);

  const filteredCustomers = useMemo(() => {
    return customers.filter((customer) => {
      const linked = petsByCustomer.get(customer.id) || [];

      if (filterMode === 'dogs' && !linked.some((p) => p.petType === 'Dog')) return false;
      if (filterMode === 'cats' && !linked.some((p) => p.petType === 'Cat')) return false;
      if (filterMode === 'medical' && !linked.some((p) => hasMedicalAlert(p.medicalCondition))) {
        return false;
      }
      if (filterMode === 'vax') {
        const hasDue = linked.some((p) => {
          const st = getVaccinationStatus(p.vaccinationDueDate).status;
          return st === 'Overdue' || st === 'Due Soon';
        });
        if (!hasDue) return false;
      }

      if (!normalizedQuery) return true;
      const haystack = [
        customer.id,
        customer.name,
        customer.phone,
        customer.email,
        customer.emergencyVetName,
        customer.notes,
        ...linked.flatMap((p) => [p.name, p.breed, p.petType, p.medicalCondition, p.behaviour]),
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(normalizedQuery);
    });
  }, [customers, petsByCustomer, filterMode, normalizedQuery]);

  const inspectedPet = useMemo(
    () => (inspectedPetId ? pets.find((p) => p.id === inspectedPetId) || null : null),
    [inspectedPetId, pets]
  );
  const inspectedCustomer = inspectedPet ? customerMap.get(inspectedPet.customerId) || null : null;
  const inspectedSiblings = inspectedCustomer
    ? petsByCustomer.get(inspectedCustomer.id) || []
    : [];

  const handleOpenNewCustomer = () => {
    if (!isAdmin) {
      addToast('Unlock Manager PIN to register new customers', 'info');
      onRequestAdminPin();
      return;
    }
    setEditingCustomer(null);
    setCustomerSheetOpen(true);
  };

  const handleOpenEditCustomer = (customer: CustomerProfile) => {
    if (!isAdmin) {
      addToast('Unlock Manager PIN to edit customer records', 'info');
      onRequestAdminPin();
      return;
    }
    setEditingCustomer(customer);
    setCustomerSheetOpen(true);
  };

  const handleOpenNewPet = (forCustomerId?: string) => {
    if (!isAdmin) {
      addToast('Unlock Manager PIN to add pet collector cards', 'info');
      onRequestAdminPin();
      return;
    }
    if (customers.length === 0) {
      addToast('Register a customer first to assign a Customer ID', 'info');
      setEditingCustomer(null);
      setCustomerSheetOpen(true);
      return;
    }
    setEditingPet(null);
    setDefaultCustomerId(forCustomerId || customers[0]?.id);
    setPetSheetOpen(true);
  };

  const handleOpenEditPet = (pet: PetProfile) => {
    if (!isAdmin) {
      addToast('Unlock Manager PIN to edit pet cards', 'info');
      onRequestAdminPin();
      return;
    }
    setEditingPet(pet);
    setDefaultCustomerId(pet.customerId);
    setPetSheetOpen(true);
  };

  if (loading && !data) {
    return (
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        <SkeletonCard />
        <SkeletonCard />
        <SkeletonCard />
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Header & Manager Action Row */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-extrabold tracking-tight text-slate-900 dark:text-white">
            Customer Database &amp; Pet Cards
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Unique Customer IDs with holographic Dog &amp; Cat collector cards · Staff can log +1 Visit anytime.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => handleOpenNewPet()}
            className="min-h-[42px] px-3.5 rounded-xl bg-white dark:bg-[#161B22] border border-slate-200 dark:border-slate-700 hover:border-[#FC8019] text-slate-800 dark:text-slate-100 text-xs font-bold inline-flex items-center gap-1.5 spring-press whitespace-nowrap"
          >
            {!isAdmin && <Lock className="w-3.5 h-3.5 text-slate-400" />}
            <Plus className="w-3.5 h-3.5 text-[#FC8019]" />
            Add Pet Card
          </button>

          <button
            type="button"
            onClick={handleOpenNewCustomer}
            className="min-h-[42px] px-4 rounded-xl bg-[#FC8019] hover:bg-[#E56E0C] text-white text-xs font-extrabold inline-flex items-center gap-1.5 spring-press whitespace-nowrap shadow-sm shadow-[#FC8019]/25"
          >
            {!isAdmin && <Lock className="w-3.5 h-3.5 opacity-90" />}
            <UserPlus className="w-3.5 h-3.5" />
            New Customer
          </button>
        </div>
      </div>

      {/* 4-Metric KPI Strip (Single-Elevation, Tabular-Nums) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-2xl bg-white dark:bg-[#161B22] border border-slate-200/80 dark:border-slate-800 p-4">
          <div className="flex items-center justify-between text-slate-500 dark:text-slate-400">
            <span className="text-xs font-semibold">Customers</span>
            <Users className="w-4 h-4 text-[#FC8019]" />
          </div>
          <p className="text-2xl font-extrabold text-slate-900 dark:text-white mt-1.5 font-mono tabular-nums">
            {customers.length}
          </p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
            Unique PAW-IDs issued
          </p>
        </div>

        <div className="rounded-2xl bg-white dark:bg-[#161B22] border border-slate-200/80 dark:border-slate-800 p-4">
          <div className="flex items-center justify-between text-slate-500 dark:text-slate-400">
            <span className="text-xs font-semibold">Pet Cards</span>
            <CreditCard className="w-4 h-4 text-amber-500" />
          </div>
          <p className="text-2xl font-extrabold text-slate-900 dark:text-white mt-1.5 font-mono tabular-nums">
            {pets.length}
          </p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
            {kpis.dogCount} Dogs · {kpis.catCount} Cats
          </p>
        </div>

        <div className="rounded-2xl bg-white dark:bg-[#161B22] border border-slate-200/80 dark:border-slate-800 p-4">
          <div className="flex items-center justify-between text-slate-500 dark:text-slate-400">
            <span className="text-xs font-semibold">Logged Visits</span>
            <Plus className="w-4 h-4 text-emerald-500" />
          </div>
          <p className="text-2xl font-extrabold text-slate-900 dark:text-white mt-1.5 font-mono tabular-nums">
            {kpis.totalVisits}
          </p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
            Across all households
          </p>
        </div>

        <div className="rounded-2xl bg-white dark:bg-[#161B22] border border-slate-200/80 dark:border-slate-800 p-4">
          <div className="flex items-center justify-between text-slate-500 dark:text-slate-400">
            <span className="text-xs font-semibold">Vax Alerts</span>
            <Syringe
              className={`w-4 h-4 ${
                kpis.vaxAlerts > 0 ? 'text-red-500' : 'text-emerald-500'
              }`}
            />
          </div>
          <p
            className={`text-2xl font-extrabold mt-1.5 font-mono tabular-nums ${
              kpis.vaxAlerts > 0
                ? 'text-red-600 dark:text-rose-400'
                : 'text-slate-900 dark:text-white'
            }`}
          >
            {kpis.vaxAlerts}
          </p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
            {kpis.vaxAlerts > 0 ? 'Overdue or due ≤ 30d' : 'All records up to date'}
          </p>
        </div>
      </div>

      {/* Search, Segmented Filters & View Switcher */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 bg-white dark:bg-[#161B22] border border-slate-200/80 dark:border-slate-800 rounded-2xl p-3">
        <label className="relative flex-1 min-w-0">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search PAW-ID, owner, phone, pet name, breed, or medical alert..."
            aria-label="Search customers and pet cards"
            className="w-full min-h-[40px] pl-10 pr-3 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200/80 dark:border-slate-700 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-[#FC8019]"
          />
        </label>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div
            role="tablist"
            aria-label="Filter pet records"
            className="inline-flex items-center p-1 rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-200/60 dark:border-slate-800 overflow-x-auto no-scrollbar max-w-full"
          >
            {(
              [
                { id: 'all', label: 'All' },
                { id: 'dogs', label: 'Dogs' },
                { id: 'cats', label: 'Cats' },
                { id: 'medical', label: 'Medical' },
                { id: 'vax', label: 'Vax Due' },
              ] as Array<{ id: FilterMode; label: string }>
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                role="tab"
                aria-selected={filterMode === f.id}
                onClick={() => setFilterMode(f.id)}
                className={`min-h-[32px] px-3 rounded-lg text-xs font-bold transition-colors whitespace-nowrap ${
                  filterMode === f.id
                    ? 'bg-white dark:bg-slate-800 text-[#FC8019] shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          <div className="inline-flex items-center p-1 rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-200/60 dark:border-slate-800">
            <button
              type="button"
              onClick={() => setViewMode('cards')}
              className={`min-h-[32px] px-2.5 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 ${
                viewMode === 'cards'
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              Cards
            </button>
            <button
              type="button"
              onClick={() => setViewMode('directory')}
              className={`min-h-[32px] px-2.5 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 ${
                viewMode === 'directory'
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              <List className="w-3.5 h-3.5" />
              Directory
            </button>
          </div>
        </div>
      </div>

      {/* Main Content: Collector Card Grid OR Customer Directory */}
      {viewMode === 'cards' ? (
        filteredPets.length === 0 ? (
          <div className="rounded-2xl bg-white dark:bg-[#161B22] border border-slate-200/80 dark:border-slate-800 p-10 text-center space-y-3">
            <p className="text-sm font-bold text-slate-900 dark:text-white">
              No matching pet collector cards
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm mx-auto">
              Try clearing your search or filter, or register a new customer with their pet.
            </p>
            {(search || filterMode !== 'all') && (
              <button
                type="button"
                onClick={() => {
                  setSearch('');
                  setFilterMode('all');
                }}
                className="min-h-[38px] px-4 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-bold text-slate-800 dark:text-slate-100 spring-press"
              >
                Reset Filters
              </button>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
            {filteredPets.map((pet) => {
              const customer = customerMap.get(pet.customerId);
              if (!customer) return null;
              return (
                <PetCollectorCard
                  key={pet.id}
                  pet={pet}
                  customer={customer}
                  isAdmin={isAdmin}
                  onLogVisit={incrementCustomerVisit}
                  onInspect={(p) => setInspectedPetId(p.id)}
                  onEditPet={handleOpenEditPet}
                  onCardExported={(petName) =>
                    addToast(`Downloaded ${petName}'s collector card PNG`)
                  }
                  onCardExportError={(msg) => addToast(msg, 'error')}
                />
              );
            })}
          </div>
        )
      ) : filteredCustomers.length === 0 ? (
        <div className="rounded-2xl bg-white dark:bg-[#161B22] border border-slate-200/80 dark:border-slate-800 p-10 text-center space-y-2">
          <p className="text-sm font-bold text-slate-900 dark:text-white">
            No matching customer accounts
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Adjust your filter or register a new household under a unique PAW-ID.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredCustomers.map((customer) => {
            const linkedPets = petsByCustomer.get(customer.id) || [];
            const loyalty = getLoyaltyTier(customer.visitCount);
            return (
              <section
                key={customer.id}
                className="rounded-2xl bg-white dark:bg-[#161B22] border border-slate-200/80 dark:border-slate-800 p-4 space-y-3"
              >
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                      <span className="font-mono text-xs font-extrabold text-[#FC8019] tabular-nums">
                        {customer.id}
                      </span>
                      <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
                        {customer.name}
                      </h3>
                      <span className="text-xs font-bold text-slate-500 dark:text-slate-400">
                        · {loyalty.label}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600 dark:text-slate-300">
                      {customer.phone && (
                        <a
                          href={`tel:${customer.phone}`}
                          className="font-mono inline-flex items-center gap-1 hover:text-[#FC8019]"
                        >
                          <Phone className="w-3.5 h-3.5 text-slate-400" />
                          {customer.phone}
                        </a>
                      )}
                      {customer.emergencyVetName && (
                        <span className="inline-flex items-center gap-1">
                          <Stethoscope className="w-3.5 h-3.5 text-slate-400" />
                          Vet: {customer.emergencyVetName}
                          {customer.emergencyVetPhone ? ` (${customer.emergencyVetPhone})` : ''}
                        </span>
                      )}
                      {customer.lastVisitAt && (
                        <span className="text-slate-500 dark:text-slate-400">
                          Last visit {formatRelativeTime(customer.lastVisitAt)}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <div className="px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-900 font-mono text-xs font-extrabold text-slate-900 dark:text-white tabular-nums">
                      Visit #{customer.visitCount}
                    </div>

                    <button
                      type="button"
                      onClick={() => incrementCustomerVisit(customer.id)}
                      className="min-h-[38px] px-3.5 rounded-xl bg-[#FC8019] hover:bg-[#E56E0C] text-white text-xs font-extrabold inline-flex items-center gap-1 spring-press"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      +1 Visit
                    </button>

                    <button
                      type="button"
                      onClick={() => handleOpenNewPet(customer.id)}
                      className="min-h-[38px] px-3 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 text-xs font-bold inline-flex items-center gap-1 spring-press"
                    >
                      {!isAdmin && <Lock className="w-3 h-3 text-slate-400" />}
                      Add Pet
                    </button>

                    {isAdmin && (
                      <button
                        type="button"
                        onClick={() => handleOpenEditCustomer(customer)}
                        aria-label={`Edit ${customer.name}`}
                        className="min-w-[38px] min-h-[38px] rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 inline-flex items-center justify-center spring-press"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                {/* Linked Pets Row */}
                <div className="pt-2.5 border-t border-slate-100 dark:border-slate-800">
                  {linkedPets.length === 0 ? (
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      No pets linked yet under {customer.id}.
                    </p>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                      {linkedPets.map((pet) => {
                        const vax = getVaccinationStatus(pet.vaccinationDueDate);
                        const medAlert = hasMedicalAlert(pet.medicalCondition);
                        return (
                          <button
                            key={pet.id}
                            type="button"
                            onClick={() => setInspectedPetId(pet.id)}
                            className="flex items-center gap-3 p-2.5 rounded-xl bg-slate-50 dark:bg-slate-900/70 hover:bg-slate-100 dark:hover:bg-slate-800/80 border border-slate-200/70 dark:border-slate-800 text-left transition-colors spring-press"
                          >
                            <div className="w-12 h-12 rounded-xl overflow-hidden bg-slate-200 dark:bg-slate-800 shrink-0 flex items-center justify-center">
                              {pet.photoUrl ? (
                                <img
                                  src={pet.photoUrl}
                                  alt={pet.name}
                                  className="w-full h-full object-cover"
                                />
                              ) : pet.petType === 'Dog' ? (
                                <Dog className="w-5 h-5 text-amber-500" />
                              ) : (
                                <Cat className="w-5 h-5 text-teal-500" />
                              )}
                            </div>
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center justify-between gap-2">
                                <p className="text-sm font-extrabold text-slate-900 dark:text-white truncate">
                                  {pet.name}
                                </p>
                                <span className="font-mono text-[10px] font-bold uppercase text-slate-500 dark:text-slate-400 shrink-0">
                                  {pet.petType}
                                </span>
                              </div>
                              <p className="text-xs text-slate-600 dark:text-slate-300 truncate">
                                {pet.breed}
                              </p>
                              <p className="text-[11px] font-mono tabular-nums mt-0.5 truncate">
                                <span
                                  className={
                                    vax.status === 'Overdue'
                                      ? 'text-red-600 dark:text-rose-400 font-bold'
                                      : vax.status === 'Due Soon'
                                      ? 'text-amber-700 dark:text-amber-300 font-bold'
                                      : 'text-emerald-700 dark:text-emerald-400'
                                  }
                                >
                                  Vax: {vax.status}
                                </span>
                                {medAlert && (
                                  <span className="text-rose-600 dark:text-rose-400 font-bold">
                                    {' '}
                                    · Medical Alert
                                  </span>
                                )}
                              </p>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              </section>
            );
          })}
        </div>
      )}

      {/* Modals & Editor Bottom Sheets */}
      <PetCardInspectorModal
        open={Boolean(inspectedPet && inspectedCustomer)}
        onClose={() => setInspectedPetId(null)}
        pet={inspectedPet}
        customer={inspectedCustomer}
        siblingPets={inspectedSiblings}
        isAdmin={isAdmin}
        onSelectPet={(p) => setInspectedPetId(p.id)}
        onLogVisit={incrementCustomerVisit}
        onEditPet={handleOpenEditPet}
        onEditCustomer={handleOpenEditCustomer}
        onCardExported={(petName) => addToast(`Downloaded ${petName}'s collector card PNG`)}
        onCardExportError={(msg) => addToast(msg, 'error')}
      />

      <CustomerEditorSheet
        open={customerSheetOpen}
        onClose={() => setCustomerSheetOpen(false)}
        editingCustomer={editingCustomer}
        linkedPetCount={
          editingCustomer ? (petsByCustomer.get(editingCustomer.id) || []).length : 0
        }
      />

      <PetEditorSheet
        open={petSheetOpen}
        onClose={() => setPetSheetOpen(false)}
        customers={customers}
        defaultCustomerId={defaultCustomerId}
        editingPet={editingPet}
      />
    </div>
  );
}
