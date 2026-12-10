import { useEffect, useRef, useState } from 'react';
import {
  Cat,
  Package,
  ClipboardList,
  ArrowLeftRight,
  Sparkles,
  Plus,
  Sun,
  Moon,
  Shield,
  ShieldCheck,
  User,
  PawPrint,
  LogOut,
  Cloud,
} from 'lucide-react';
import { AppProvider, useApp } from './context/AppContext';
import type { ActiveTab } from './types';
import SuitesTab from './components/suites/SuitesTab';
import InventoryTab from './components/inventory/InventoryTab';
import RosterTab from './components/roster/RosterTab';
import HandoverTab from './components/roster/HandoverTab';
import CopilotTab from './components/copilot/CopilotTab';
import QuickActionDrawer from './components/voice/QuickActionDrawer';
import VoiceOpsSheet from './components/voice/VoiceOpsSheet';
import SnapItemSheet from './components/inventory/SnapItemSheet';
import PinModal from './components/ui/PinModal';
import ManagerProxyBar from './components/ui/ManagerProxyBar';
import ToastContainer from './components/ui/ToastContainer';

const TABS: Array<{ id: ActiveTab; label: string; shortLabel: string; icon: typeof Cat }> = [
  { id: 'suites', label: 'Suites', shortLabel: 'Suites', icon: Cat },
  { id: 'inventory', label: 'Shelf Stock', shortLabel: 'Stock', icon: Package },
  { id: 'roster', label: 'Roster', shortLabel: 'Roster', icon: ClipboardList },
  { id: 'handover', label: 'Handover', shortLabel: 'Handover', icon: ArrowLeftRight },
  { id: 'copilot', label: 'Ops AI', shortLabel: 'Ops AI', icon: Sparkles },
];

function PawOpsShell() {
  const {
    darkMode,
    setDarkMode,
    staffName,
    setStaffName,
    staffOptions,
    isAdmin,
    metrics,
    firebaseUser,
    cloudSynced,
    signInWithGoogleAccount,
    signOutAccount,
  } = useApp();

  const [activeTab, setActiveTab] = useState<ActiveTab>('suites');
  const [pinModalOpen, setPinModalOpen] = useState(false);
  const [quickDrawerOpen, setQuickDrawerOpen] = useState(false);
  const [voiceOpen, setVoiceOpen] = useState(false);
  const [snapOpen, setSnapOpen] = useState(false);
  const [addSuiteOpen, setAddSuiteOpen] = useState(false);
  const [addTaskOpen, setAddTaskOpen] = useState(false);

  const searchInputRef = useRef<HTMLInputElement | null>(null);

  // Desktop keyboard shortcuts: "/" to search Shelf Stock, "N" for new item / quick drawer
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const activeTag = document.activeElement?.tagName;
      const isEditing =
        activeTag === 'INPUT' ||
        activeTag === 'TEXTAREA' ||
        activeTag === 'SELECT' ||
        (document.activeElement as HTMLElement | null)?.isContentEditable;
      if (isEditing || e.metaKey || e.ctrlKey || e.altKey) return;

      if (e.key === '/') {
        e.preventDefault();
        setActiveTab('inventory');
        window.setTimeout(() => searchInputRef.current?.focus(), 60);
      } else if (e.key.toLowerCase() === 'n') {
        e.preventDefault();
        setQuickDrawerOpen(true);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  return (
    <div className="min-h-[100dvh] flex flex-col lg:flex-row bg-[#F7F8FA] dark:bg-[#0D1117]">
      {/* Desktop Fixed Left Sidebar (>=1024px) */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 bg-white dark:bg-[#161B22] border-r border-slate-200/80 dark:border-slate-800 p-4 justify-between z-30">
        <div className="space-y-6">
          <div className="flex items-center gap-2.5 px-2 pt-1">
            <div className="w-9 h-9 rounded-xl bg-[#FC8019] text-white flex items-center justify-center shrink-0">
              <PawPrint className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h1 className="text-base font-extrabold tracking-tight text-slate-900 dark:text-white leading-none">
                PawOps
              </h1>
              <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                Retail &amp; Cat Boarding OS
              </p>
            </div>
          </div>

          <nav aria-label="Primary navigation" className="space-y-1">
            {TABS.map((tab) => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`w-full min-h-[44px] flex items-center justify-between px-3.5 py-2.5 rounded-xl text-sm font-bold transition-colors spring-press ${
                    isActive
                      ? 'bg-[#FC8019]/12 text-[#FC8019]'
                      : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/70 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <span className="flex items-center gap-3 whitespace-nowrap">
                    <Icon className="w-4 h-4 shrink-0" />
                    {tab.label}
                  </span>
                  {tab.id === 'inventory' && metrics.lowStockCount > 0 && (
                    <span className="px-2 py-0.5 rounded-md bg-red-500/15 text-red-600 dark:text-red-400 text-[11px] font-mono font-bold tabular-nums">
                      {metrics.lowStockCount}
                    </span>
                  )}
                  {tab.id === 'roster' && metrics.overdueTasks > 0 && (
                    <span className="px-2 py-0.5 rounded-md bg-amber-500/15 text-amber-700 dark:text-amber-300 text-[11px] font-mono font-bold tabular-nums">
                      {metrics.overdueTasks}
                    </span>
                  )}
                  {tab.id === 'copilot' && metrics.humanTicketsOpen > 0 && (
                    <span className="px-2 py-0.5 rounded-md bg-red-500 text-white text-[11px] font-mono font-bold tabular-nums">
                      {metrics.humanTicketsOpen}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        <div className="space-y-3 pt-4 border-t border-slate-100 dark:border-slate-800">
          <button
            type="button"
            onClick={() => setQuickDrawerOpen(true)}
            className="w-full min-h-[44px] py-2.5 rounded-xl bg-[#FC8019] hover:bg-[#E56E0C] text-white text-xs font-bold inline-flex items-center justify-center gap-2 shadow-md shadow-[#FC8019]/25 spring-press"
          >
            <Plus className="w-4 h-4" />
            Quick Ops (N)
          </button>

          <p className="text-[11px] text-center text-slate-400 font-mono">
            / Search · N New · Esc Close
          </p>
        </div>
      </aside>

      {/* Main Content Wrapper */}
      <div className="flex-1 lg:pl-64 flex flex-col min-h-[100dvh]">
        {/* Sticky Top Header (Compact <= 56px on mobile) */}
        <header className="sticky top-0 z-30 h-14 bg-white/92 dark:bg-[#161B22]/92 backdrop-blur-md border-b border-slate-200/80 dark:border-slate-800 px-3 sm:px-4 lg:px-6 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 lg:hidden min-w-0">
            <div className="w-8 h-8 rounded-xl bg-[#FC8019] text-white flex items-center justify-center shrink-0">
              <PawPrint className="w-4 h-4" />
            </div>
            <span className="text-sm font-extrabold tracking-tight text-slate-900 dark:text-white whitespace-nowrap">
              PawOps
            </span>
          </div>

          <div className="hidden lg:flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
            <span>{TABS.find((t) => t.id === activeTab)?.label}</span>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {/* Staff Name Selector */}
            <label className="min-h-[38px] inline-flex items-center gap-1.5 px-2 sm:px-2.5 py-1 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-semibold text-slate-800 dark:text-slate-100 max-w-[130px] sm:max-w-[180px]">
              <User className="w-3.5 h-3.5 text-[#FC8019] shrink-0" />
              <select
                value={staffName}
                onChange={(e) => setStaffName(e.target.value)}
                aria-label="Active staff member"
                className="bg-transparent focus:outline-none cursor-pointer pr-1 truncate w-full"
              >
                {staffOptions.map((member) => (
                  <option key={member} value={member} className="bg-white dark:bg-slate-900">
                    {member}
                  </option>
                ))}
              </select>
            </label>

            {/* Google Cloud Sync / Sign-In */}
            {firebaseUser ? (
              <button
                type="button"
                onClick={signOutAccount}
                title={`Signed in as ${firebaseUser.email || firebaseUser.displayName} · Click to sign out`}
                className="min-h-[38px] inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-emerald-500/12 border border-emerald-500/25 text-emerald-700 dark:text-emerald-300 text-xs font-bold whitespace-nowrap spring-press"
              >
                {firebaseUser.photoURL ? (
                  <img
                    src={firebaseUser.photoURL}
                    alt={firebaseUser.displayName || 'Account'}
                    className="w-5 h-5 rounded-full object-cover"
                    referrerPolicy="no-referrer"
                  />
                ) : (
                  <Cloud className="w-3.5 h-3.5" />
                )}
                <span className="hidden md:inline">{cloudSynced ? 'Synced' : 'Account'}</span>
                <LogOut className="w-3.5 h-3.5 opacity-80" />
              </button>
            ) : (
              <button
                type="button"
                onClick={signInWithGoogleAccount}
                className="min-h-[38px] inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-100 hover:border-[#FC8019] text-xs font-bold whitespace-nowrap shadow-xs spring-press"
                aria-label="Sign in with Google"
              >
                <svg className="w-3.5 h-3.5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="#4285F4"
                    d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
                  />
                  <path
                    fill="#EA4335"
                    d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
                  />
                </svg>
                <span className="hidden sm:inline">Sign in with Google</span>
              </button>
            )}

            {/* Role Switcher (Staff vs Manager/Admin PIN) */}
            <button
              type="button"
              onClick={() => setPinModalOpen(true)}
              className={`min-h-[38px] inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-xl text-xs font-bold border whitespace-nowrap spring-press ${
                isAdmin
                  ? 'bg-[#FC8019]/12 border-[#FC8019] text-[#FC8019]'
                  : 'bg-slate-100 dark:bg-slate-800 border-transparent text-slate-700 dark:text-slate-200 hover:bg-slate-200/80 dark:hover:bg-slate-700'
              }`}
              aria-label={isAdmin ? 'Manager Admin Mode active' : 'Switch to Manager Admin Mode'}
            >
              {isAdmin ? <ShieldCheck className="w-3.5 h-3.5" /> : <Shield className="w-3.5 h-3.5" />}
              <span className="hidden sm:inline">{isAdmin ? 'Admin' : 'Staff'}</span>
            </button>

            {/* Manual Light / Dark Mode Toggle */}
            <button
              type="button"
              onClick={() => setDarkMode((prev) => !prev)}
              className="min-w-[38px] min-h-[38px] rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:text-[#FC8019] flex items-center justify-center spring-press"
              aria-label={darkMode ? 'Switch to light theme' : 'Switch to dark theme'}
            >
              {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
          </div>
        </header>

        {/* Persistent Manager Proxy & Backdated Time Bar (Visible in Admin Mode) */}
        <ManagerProxyBar />

        {/* Active Tab Viewport */}
        <main className="flex-1 p-4 lg:p-6 pb-24 lg:pb-8 max-w-7xl w-full mx-auto">
          {activeTab === 'suites' && (
            <SuitesTab addModalOpen={addSuiteOpen} setAddModalOpen={setAddSuiteOpen} />
          )}
          {activeTab === 'inventory' && (
            <InventoryTab
              searchInputRef={searchInputRef}
              snapOpen={snapOpen}
              setSnapOpen={setSnapOpen}
            />
          )}
          {activeTab === 'roster' && (
            <RosterTab addTaskOpen={addTaskOpen} setAddTaskOpen={setAddTaskOpen} />
          )}
          {activeTab === 'handover' && <HandoverTab />}
          {activeTab === 'copilot' && <CopilotTab />}
        </main>
      </div>

      {/* Mobile Floating "+" Quick-Action Button (Thumb Zone) */}
      <button
        type="button"
        onClick={() => setQuickDrawerOpen(true)}
        className="lg:hidden fixed right-4 bottom-20 z-30 w-14 h-14 rounded-full bg-[#FC8019] hover:bg-[#E56E0C] text-white shadow-lg shadow-[#FC8019]/35 flex items-center justify-center spring-press focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-[#FC8019]"
        aria-label="Open Quick Actions"
      >
        <Plus className="w-6 h-6" />
      </button>

      {/* Mobile 5-Tab Bottom Navigation Bar (<1024px) */}
      <nav
        aria-label="Mobile bottom navigation"
        className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-white/95 dark:bg-[#161B22]/95 backdrop-blur-md border-t border-slate-200/80 dark:border-slate-800 px-1 pt-1 pb-safe grid grid-cols-5 h-15"
      >
        {TABS.map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`min-h-[48px] flex flex-col items-center justify-center gap-0.5 rounded-xl text-[10px] font-bold transition-colors spring-press ${
                isActive ? 'text-[#FC8019]' : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              <span className="relative">
                <Icon className="w-5 h-5" />
                {tab.id === 'copilot' && metrics.humanTicketsOpen > 0 && (
                  <span className="absolute -top-1 -right-1.5 w-2.5 h-2.5 rounded-full bg-red-500 border border-white dark:border-[#161B22]" />
                )}
              </span>
              <span className="whitespace-nowrap">{tab.shortLabel}</span>
            </button>
          );
        })}
      </nav>

      {/* Global Drawers & Modals */}
      <QuickActionDrawer
        open={quickDrawerOpen}
        onClose={() => setQuickDrawerOpen(false)}
        onSnapItem={() => {
          setActiveTab('inventory');
          setSnapOpen(true);
        }}
        onVoiceLog={() => setVoiceOpen(true)}
      />
      <VoiceOpsSheet open={voiceOpen} onClose={() => setVoiceOpen(false)} />
      <SnapItemSheet open={snapOpen && activeTab !== 'inventory'} onClose={() => setSnapOpen(false)} />
      <PinModal open={pinModalOpen} onClose={() => setPinModalOpen(false)} />
      <ToastContainer />
    </div>
  );
}

export default function App() {
  return (
    <AppProvider>
      <PawOpsShell />
    </AppProvider>
  );
}
