import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  MessageSquare,
  MapPin,
  Scale,
  Send,
  Trash2,
  Loader2,
  Navigation,
  ExternalLink,
  AlertTriangle,
  CheckCircle2,
  Sparkles,
  ShieldAlert,
  Mail,
  LogIn,
  Bot,
  Check,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import {
  fsAddChatMessage,
  fsClearChatMessages,
  subscribeChatMessages,
} from '../../services/firestoreSync';
import { sendGmailMessage, WorkspaceTokenExpiredError } from '../../services/googleWorkspace';
import type { ChatGroundingLink, ChatMessage, ClientTicket, DecisionTriageResult } from '../../types';
import { formatClockTime, formatRelativeTime } from '../../utils/timeUtils';
import BottomSheet from '../ui/BottomSheet';

type CopilotMode = 'chat' | 'comms' | 'maps' | 'triage';

const CHAT_STARTERS = [
  'Summarize which low-stock SKUs need urgent reordering today.',
  'Draft a warm evening update for occupied boarding suites.',
  'Suggest a 15-minute shift handover checklist for tonight.',
];

const MAPS_PRESETS = [
  '24/7 emergency veterinary clinic near me',
  'Wholesale cat litter and pet food distributor nearby',
  'Feline veterinary pharmacy open now nearby',
];

const TRIAGE_PRESETS = [
  'Guest cat in Suite 1 vomited twice in the last hour and is hiding behind the litter box refusing food.',
  'Bentonite clumping litter is down to 2 bags ahead of a fully booked weekend boarding rush.',
  'Walk-in customer wants to compare grain-free wet food options for a senior tabby cat.',
];

const INQUIRY_PRESETS = [
  {
    label: 'Routine Check-In',
    text: 'Hi team! Just checking how Miso is doing today and when she last ate?',
  },
  {
    label: 'Urgent / Early Pickup',
    text: 'Please check right away — I need to arrange an early pickup in 30 minutes and want to make sure she has not skipped any medication!',
  },
];

export default function CopilotTab() {
  const {
    data,
    metrics,
    firebaseUser,
    cloudSynced,
    workspaceToken,
    signInWithGoogleAccount,
    invalidateWorkspaceToken,
    submitClientInquiry,
    resolveClientTicket,
    addToast,
  } = useApp();
  const [mode, setMode] = useState<CopilotMode>('chat');

  // --- Multi-turn Chat State ---
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [chatInput, setChatInput] = useState('');
  const [chatLoading, setChatLoading] = useState(false);
  const chatEndRef = useRef<HTMLDivElement | null>(null);

  // --- Client Comms & Ticket Escalation State ---
  const occupiedOrAllSuites = useMemo(() => {
    const all = data?.suites || [];
    const occupied = all.filter((s) => s.status === 'Occupied');
    return occupied.length > 0 ? occupied : all;
  }, [data?.suites]);

  const [commsSuiteId, setCommsSuiteId] = useState<string>('');
  const [clientEmail, setClientEmail] = useState('');
  const [inquiryText, setInquiryText] = useState('');
  const [submittingInquiry, setSubmittingInquiry] = useState(false);
  const [draftingReportEmail, setDraftingReportEmail] = useState(false);

  // Gmail Confirm Modal (used for both Report Card emails & Ticket Replies)
  const [gmailModalOpen, setGmailModalOpen] = useState(false);
  const [gmailTo, setGmailTo] = useState('');
  const [gmailSubject, setGmailSubject] = useState('');
  const [gmailBody, setGmailBody] = useState('');
  const [gmailPhoto, setGmailPhoto] = useState<string | undefined>(undefined);
  const [activeTicketId, setActiveTicketId] = useState<string | null>(null);
  const [sendingGmail, setSendingGmail] = useState(false);

  // --- Google Maps Grounding State ---
  const [mapsQuery, setMapsQuery] = useState('');
  const [coords, setCoords] = useState<{ latitude: number; longitude: number } | null>(null);
  const [locating, setLocating] = useState(false);
  const [mapsLoading, setMapsLoading] = useState(false);
  const [mapsAnswer, setMapsAnswer] = useState('');
  const [mapsPlaces, setMapsPlaces] = useState<ChatGroundingLink[]>([]);
  const [mapsError, setMapsError] = useState('');

  // --- Gemini Decision 1 Triage State ---
  const [scenario, setScenario] = useState('');
  const [triageLoading, setTriageLoading] = useState(false);
  const [triageResult, setTriageResult] = useState<DecisionTriageResult | null>(null);
  const [triageError, setTriageError] = useState('');

  const useCloud = Boolean(firebaseUser && firebaseUser.emailVerified && cloudSynced);
  const uid = firebaseUser?.uid || '';

  useEffect(() => {
    if (!commsSuiteId && occupiedOrAllSuites.length > 0) {
      setCommsSuiteId(occupiedOrAllSuites[0].id);
      setClientEmail(occupiedOrAllSuites[0].parentEmail || '');
    }
  }, [commsSuiteId, occupiedOrAllSuites]);

  const selectedCommsSuite = useMemo(
    () => (data?.suites || []).find((s) => s.id === commsSuiteId) || occupiedOrAllSuites[0] || null,
    [data?.suites, commsSuiteId, occupiedOrAllSuites]
  );

  // Subscribe to Firestore chat thread when signed in
  useEffect(() => {
    if (!useCloud || !uid) return;
    const unsub = subscribeChatMessages(
      uid,
      (cloudMessages) => setMessages(cloudMessages),
      (err) => {
        console.error(err);
        addToast('Could not sync chat history from cloud', 'error');
      }
    );
    return () => unsub();
  }, [useCloud, uid, addToast]);

  useEffect(() => {
    if (mode === 'chat') {
      chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages.length, chatLoading, mode]);

  const contextSnapshot = useMemo(() => {
    if (!data) return null;
    return {
      occupiedSuites: data.suites
        .filter((s) => s.status === 'Occupied')
        .map((s) => ({ id: s.id, name: s.name, guestCat: s.guestCat, lastAction: s.lastAction })),
      lowStock: data.inventory
        .filter((i) => i.stock <= i.minThreshold)
        .map((i) => ({ id: i.id, name: i.name, stock: i.stock, min: i.minThreshold })),
      teamOnDuty: data.employees
        .filter((e) => e.status === 'On Duty')
        .map((e) => `${e.name} (${e.hierarchyLabel})`),
      openTasks: data.roster.filter((t) => !t.completed).length,
    };
  }, [data]);

  const sendChatMessage = async (textOverride?: string) => {
    const trimmed = (textOverride ?? chatInput).trim();
    if (!trimmed || chatLoading) return;

    const userMsg: ChatMessage = {
      id: `MSG-${Date.now()}-u`,
      role: 'user',
      text: trimmed,
      timestamp: new Date().toISOString(),
    };

    const nextHistory = [...messages, userMsg];
    if (!useCloud) setMessages(nextHistory);
    setChatInput('');
    setChatLoading(true);

    try {
      if (useCloud && uid) {
        await fsAddChatMessage(uid, { id: userMsg.id, role: 'user', text: userMsg.text });
      }

      const res = await fetch('/api/ai/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messages: nextHistory.map((m) => ({ role: m.role, text: m.text })),
          contextSnapshot,
        }),
      });
      const json = (await res.json()) as { reply?: string; error?: string };
      if (!res.ok || !json.reply) {
        throw new Error(json.error || 'Ops Copilot could not generate a reply.');
      }

      const modelMsg: ChatMessage = {
        id: `MSG-${Date.now() + 1}-m`,
        role: 'model',
        text: json.reply,
        timestamp: new Date().toISOString(),
      };

      if (useCloud && uid) {
        await fsAddChatMessage(uid, { id: modelMsg.id, role: 'model', text: modelMsg.text });
      } else {
        setMessages((prev) => [...prev, modelMsg]);
      }
    } catch (err) {
      addToast(err instanceof Error ? err.message : 'Chat request failed', 'error');
    } finally {
      setChatLoading(false);
    }
  };

  const handleClearChat = async () => {
    if (messages.length === 0) return;
    if (useCloud && uid) {
      try {
        await fsClearChatMessages(
          uid,
          messages.map((m) => m.id)
        );
        addToast('Conversation cleared', 'info');
      } catch {
        addToast('Could not clear cloud chat history', 'error');
      }
    } else {
      setMessages([]);
      addToast('Conversation cleared', 'info');
    }
  };

  // --- Client Comms Handlers ---
  const handleDraftReportCardEmail = async () => {
    if (!selectedCommsSuite || draftingReportEmail) return;
    setDraftingReportEmail(true);
    try {
      const res = await fetch('/api/ai/client-email-draft', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          suiteId: selectedCommsSuite.id,
          suiteName: selectedCommsSuite.name,
          guestCat: selectedCommsSuite.guestCat || 'your cat',
          careInstructions: selectedCommsSuite.careInstructions,
          aiReport: selectedCommsSuite.aiReport,
          logs: selectedCommsSuite.logs,
          hasPhoto: Boolean(selectedCommsSuite.photoUrl),
        }),
      });
      const json = (await res.json()) as { subject?: string; body?: string; error?: string };
      if (!res.ok || !json.subject || !json.body) {
        throw new Error(json.error || 'Could not draft daily report email.');
      }
      setActiveTicketId(null);
      setGmailTo(clientEmail.trim() || selectedCommsSuite.parentEmail || '');
      setGmailSubject(json.subject);
      setGmailBody(json.body);
      setGmailPhoto(
        selectedCommsSuite.photoUrl.startsWith('data:image/')
          ? selectedCommsSuite.photoUrl
          : undefined
      );
      setGmailModalOpen(true);
    } catch (err) {
      addToast(err instanceof Error ? err.message : 'Email draft failed', 'error');
    } finally {
      setDraftingReportEmail(false);
    }
  };

  const handleSubmitClientInquiry = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCommsSuite || !inquiryText.trim() || submittingInquiry) return;
    setSubmittingInquiry(true);
    const created = await submitClientInquiry({
      suiteId: selectedCommsSuite.id,
      clientEmail: clientEmail.trim() || selectedCommsSuite.parentEmail || '',
      inquiry: inquiryText.trim(),
    });
    setSubmittingInquiry(false);
    if (created) {
      setInquiryText('');
    }
  };

  const openTicketReplyModal = (ticket: ClientTicket) => {
    setActiveTicketId(ticket.id);
    setGmailTo(ticket.clientEmail || '');
    setGmailSubject(`PawOps Update: ${ticket.guestCat || ticket.suiteName}`);
    setGmailBody(ticket.draftReply);
    setGmailPhoto(undefined);
    setGmailModalOpen(true);
  };

  const handleConfirmSendGmail = async () => {
    if (!gmailTo.trim()) {
      addToast('Enter a valid recipient email address', 'error');
      return;
    }
    let token = workspaceToken;
    if (!token) {
      token = await signInWithGoogleAccount();
      if (!token) return;
    }
    setSendingGmail(true);
    try {
      await sendGmailMessage(token, {
        to: gmailTo.trim(),
        subject: gmailSubject,
        body: gmailBody,
        inlineImageDataUrl: gmailPhoto,
      });
      if (activeTicketId) {
        await resolveClientTicket(activeTicketId, gmailBody);
      }
      addToast(`Email sent via Gmail to ${gmailTo.trim()}`);
      setGmailModalOpen(false);
      setActiveTicketId(null);
    } catch (err) {
      if (err instanceof WorkspaceTokenExpiredError) {
        invalidateWorkspaceToken();
      }
      addToast(err instanceof Error ? err.message : 'Could not send Gmail message', 'error');
    } finally {
      setSendingGmail(false);
    }
  };

  const requestLocation = () => {
    if (!navigator.geolocation) {
      addToast('Browser geolocation is unavailable on this device.', 'error');
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setCoords({
          latitude: pos.coords.latitude,
          longitude: pos.coords.longitude,
        });
        setLocating(false);
        addToast('Store location attached for nearby Maps results');
      },
      () => {
        setLocating(false);
        addToast('Location access declined. You can include a city name in your search.', 'info');
      },
      { enableHighAccuracy: false, timeout: 8000 }
    );
  };

  const runMapsLookup = async (queryOverride?: string) => {
    const q = (queryOverride ?? mapsQuery).trim();
    if (!q || mapsLoading) return;
    if (queryOverride) setMapsQuery(queryOverride);
    setMapsLoading(true);
    setMapsError('');

    try {
      const res = await fetch('/api/ai/maps-lookup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: q,
          latitude: coords?.latitude,
          longitude: coords?.longitude,
        }),
      });
      const json = (await res.json()) as {
        answer?: string;
        places?: ChatGroundingLink[];
        error?: string;
      };
      if (!res.ok) throw new Error(json.error || 'Maps lookup failed');
      setMapsAnswer(json.answer || '');
      setMapsPlaces(Array.isArray(json.places) ? json.places : []);
    } catch (err) {
      setMapsError(err instanceof Error ? err.message : 'Unable to fetch Maps results');
    } finally {
      setMapsLoading(false);
    }
  };

  const runDecisionTriage = async (scenarioOverride?: string) => {
    const input = (scenarioOverride ?? scenario).trim();
    if (!input || triageLoading) return;
    if (scenarioOverride) setScenario(scenarioOverride);
    setTriageLoading(true);
    setTriageError('');

    try {
      const res = await fetch('/api/ai/decision-triage', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ scenario: input }),
      });
      const json = (await res.json()) as DecisionTriageResult & { error?: string };
      if (!res.ok || !json.vetEscalation) {
        throw new Error(json.error || 'Decision triage failed');
      }
      setTriageResult(json);
    } catch (err) {
      setTriageError(err instanceof Error ? err.message : 'Decision triage unavailable');
    } finally {
      setTriageLoading(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Header & Segmented Mode Selector */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-extrabold tracking-tight text-slate-900 dark:text-white">
            PawOps Ops Copilot &amp; Client Comms
          </h2>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            Shift assistant, automated pet-parent emails, inquiry escalation, Maps lookup, and triage.
          </p>
        </div>

        <div className="inline-flex flex-wrap items-center gap-1 p-1 rounded-xl bg-slate-200/70 dark:bg-slate-800/80">
          {(
            [
              { id: 'chat', label: 'Ops Chat', icon: MessageSquare },
              { id: 'comms', label: 'Client Comms', icon: Mail },
              { id: 'maps', label: 'Nearby Maps', icon: MapPin },
              { id: 'triage', label: 'Decision Triage', icon: Scale },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            const active = mode === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setMode(item.id)}
                className={`min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap transition-colors spring-press ${
                  active
                    ? 'bg-white dark:bg-[#161B22] text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {item.label}
                {item.id === 'comms' && metrics.humanTicketsOpen > 0 && (
                  <span className="px-1.5 py-0.2 rounded bg-red-500 text-white text-[10px] font-mono font-bold tabular-nums">
                    {metrics.humanTicketsOpen}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* MODE 1: Multi-Turn Gemini Ops Chatbot */}
      {mode === 'chat' && (
        <section className="bg-white dark:bg-[#161B22] rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-[0_2px_10px_rgba(15,23,42,0.04)] dark:shadow-none flex flex-col h-[calc(100dvh-250px)] min-h-[460px] max-h-[680px]">
          <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <div className="w-8 h-8 rounded-xl bg-[#FC8019]/12 text-[#FC8019] flex items-center justify-center shrink-0">
                <Sparkles className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white truncate">
                  Floor Concierge &amp; Retail Assistant
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                  Context-aware of {data?.suites.filter((s) => s.status === 'Occupied').length ?? 0}{' '}
                  occupied suites and {data?.inventory.filter((i) => i.stock <= i.minThreshold).length ?? 0}{' '}
                  low-stock alerts
                </p>
              </div>
            </div>

            {messages.length > 0 && (
              <button
                type="button"
                onClick={handleClearChat}
                className="min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-bold text-slate-600 dark:text-slate-300 hover:text-red-600 dark:hover:text-red-400 spring-press"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Clear
              </button>
            )}
          </div>

          {/* Scrollable Message Thread */}
          <div className="flex-1 overflow-y-auto p-4 space-y-3">
            {messages.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-center max-w-md mx-auto space-y-4">
                <div className="w-12 h-12 rounded-2xl bg-[#FC8019]/12 text-[#FC8019] flex items-center justify-center">
                  <MessageSquare className="w-6 h-6" />
                </div>
                <div className="space-y-1">
                  <h4 className="text-sm font-extrabold text-slate-900 dark:text-white">
                    Ask anything about today&apos;s shift
                  </h4>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Your thread remembers follow-up questions and reads live suite, inventory, and roster status.
                  </p>
                </div>
                <div className="w-full space-y-2">
                  {CHAT_STARTERS.map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      onClick={() => sendChatMessage(prompt)}
                      className="w-full text-left px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200/80 dark:border-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:border-[#FC8019] transition-colors spring-press"
                    >
                      {prompt}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              messages.map((msg) => {
                const isUser = msg.role === 'user';
                return (
                  <div
                    key={msg.id}
                    className={`flex ${isUser ? 'justify-end' : 'justify-start'}`}
                  >
                    <div
                      className={`max-w-[85%] sm:max-w-[75%] rounded-2xl px-4 py-3 text-sm leading-relaxed whitespace-pre-wrap ${
                        isUser
                          ? 'bg-[#FC8019] text-white rounded-br-md'
                          : 'bg-slate-100 dark:bg-slate-900 text-slate-800 dark:text-slate-100 border border-slate-200/60 dark:border-slate-800 rounded-bl-md'
                      }`}
                    >
                      <p>{msg.text}</p>
                      <span
                        className={`block mt-1.5 text-[10px] font-mono tabular-nums ${
                          isUser ? 'text-white/80 text-right' : 'text-slate-400'
                        }`}
                      >
                        {formatClockTime(msg.timestamp)}
                      </span>
                    </div>
                  </div>
                );
              })
            )}

            {chatLoading && (
              <div className="flex justify-start">
                <div className="inline-flex items-center gap-2 px-4 py-2.5 rounded-2xl bg-slate-100 dark:bg-slate-900 text-xs font-semibold text-slate-500 dark:text-slate-400">
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-[#FC8019]" />
                  Thinking with live floor context...
                </div>
              </div>
            )}
            <div ref={chatEndRef} />
          </div>

          {/* Chat Composer */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void sendChatMessage();
            }}
            className="p-3 border-t border-slate-100 dark:border-slate-800 flex items-center gap-2"
          >
            <input
              type="text"
              value={chatInput}
              onChange={(e) => setChatInput(e.target.value)}
              placeholder="Ask about boarding care, restocks, or draft a pet-parent message..."
              className="flex-1 min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm focus:outline-none focus:ring-2 focus:ring-[#FC8019]"
            />
            <button
              type="submit"
              disabled={chatLoading || !chatInput.trim()}
              aria-label="Send message"
              className="min-w-[44px] min-h-[44px] px-4 rounded-xl bg-[#FC8019] hover:bg-[#E56E0C] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 spring-press disabled:opacity-50"
            >
              <Send className="w-4 h-4" />
              <span className="hidden sm:inline">Send</span>
            </button>
          </form>
        </section>
      )}

      {/* MODE 2: Client Comms & Smart Ticket Escalation */}
      {mode === 'comms' && (
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Left: Daily Report Email Launcher + Incoming Client Inquiry Triage */}
          <div className="lg:col-span-5 space-y-4">
            {/* Automated Daily Report Card Email */}
            <div className="bg-white dark:bg-[#161B22] rounded-2xl p-4 sm:p-5 border border-slate-200/80 dark:border-slate-800 space-y-3.5">
              <div className="flex items-center gap-2">
                <Mail className="w-4 h-4 text-[#FC8019]" />
                <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
                  Pet-Parent Report Card Email
                </h3>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                Compile live suite care logs, feeding status, and captured photos into a clean daily
                email — no client app install required.
              </p>

              <div className="space-y-3">
                <div>
                  <label className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                    Boarding Suite
                  </label>
                  <select
                    value={commsSuiteId}
                    onChange={(e) => {
                      const nextId = e.target.value;
                      setCommsSuiteId(nextId);
                      const found = (data?.suites || []).find((s) => s.id === nextId);
                      if (found?.parentEmail) setClientEmail(found.parentEmail);
                    }}
                    className="mt-1 w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm font-semibold"
                  >
                    {(data?.suites || []).map((suite) => (
                      <option key={suite.id} value={suite.id}>
                        {suite.name} — {suite.guestCat || suite.status}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                    Pet-Parent Email
                  </label>
                  <input
                    type="email"
                    value={clientEmail}
                    onChange={(e) => setClientEmail(e.target.value)}
                    placeholder="parent@example.com"
                    className="mt-1 w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm focus:outline-none focus:ring-2 focus:ring-[#FC8019]"
                  />
                </div>

                <button
                  type="button"
                  onClick={handleDraftReportCardEmail}
                  disabled={!selectedCommsSuite || draftingReportEmail}
                  className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#FC8019] hover:bg-[#E56E0C] text-white text-xs font-bold spring-press disabled:opacity-55"
                >
                  {draftingReportEmail ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Mail className="w-4 h-4" />
                  )}
                  {draftingReportEmail ? 'Drafting Report Email...' : 'Draft & Email Daily Report'}
                </button>
              </div>
            </div>

            {/* Incoming Client Inquiry Auto-Reply & Escalation */}
            <form
              onSubmit={handleSubmitClientInquiry}
              className="bg-white dark:bg-[#161B22] rounded-2xl p-4 sm:p-5 border border-slate-200/80 dark:border-slate-800 space-y-3.5"
            >
              <div className="flex items-center gap-2">
                <Bot className="w-4 h-4 text-[#FC8019]" />
                <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
                  Incoming Client Inquiry Handler
                </h3>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                Gemini drafts contextual replies from live suite logs and flags{' '}
                <span className="font-bold text-red-600 dark:text-red-400">
                  Human Action Required
                </span>{' '}
                tickets for urgent requests or complaints.
              </p>

              <textarea
                rows={3}
                value={inquiryText}
                onChange={(e) => setInquiryText(e.target.value)}
                placeholder="Paste or type a pet-parent message (e.g., feeding check, pickup change, or concern)..."
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm focus:outline-none focus:ring-2 focus:ring-[#FC8019]"
              />

              <div className="flex flex-wrap gap-1.5">
                {INQUIRY_PRESETS.map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => setInquiryText(preset.text)}
                    className="min-h-[32px] px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-[11px] font-semibold text-slate-600 dark:text-slate-300 hover:text-[#FC8019] spring-press"
                  >
                    Preset: {preset.label}
                  </button>
                ))}
              </div>

              <button
                type="submit"
                disabled={!selectedCommsSuite || !inquiryText.trim() || submittingInquiry}
                className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-bold spring-press disabled:opacity-55"
              >
                {submittingInquiry ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Sparkles className="w-4 h-4 text-[#FC8019]" />
                )}
                {submittingInquiry ? 'Drafting & Triaging...' : 'Process Client Inquiry'}
              </button>
            </form>
          </div>

          {/* Right: Ticket Escalation & Auto-Reply Queue */}
          <div className="lg:col-span-7 bg-white dark:bg-[#161B22] rounded-2xl p-4 sm:p-5 border border-slate-200/80 dark:border-slate-800 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
                  Smart Ticket Escalation Feed
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Urgent complaints or manual requests raise alerts; routine status checks auto-draft.
                </p>
              </div>
              {metrics.humanTicketsOpen > 0 && (
                <span className="px-2.5 py-1 rounded-md bg-red-500/15 text-red-600 dark:text-red-400 text-xs font-bold whitespace-nowrap">
                  {metrics.humanTicketsOpen} Human Action Required
                </span>
              )}
            </div>

            {(data?.clientTickets || []).length === 0 ? (
              <div className="rounded-xl bg-slate-50 dark:bg-slate-900/60 p-8 text-center space-y-2">
                <Mail className="w-7 h-7 text-slate-400 mx-auto" />
                <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                  No client inquiry tickets yet.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {(data?.clientTickets || []).map((ticket) => {
                  const isEscalated = ticket.status === 'Human Action Required';
                  const isResolved = ticket.status === 'Resolved';
                  return (
                    <article
                      key={ticket.id}
                      className={`rounded-2xl p-4 border space-y-3 ${
                        isEscalated
                          ? 'bg-red-500/5 border-red-500/40'
                          : 'bg-slate-50/70 dark:bg-slate-900/50 border-slate-200/80 dark:border-slate-800'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2 flex-wrap">
                          {isEscalated ? (
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md bg-red-500 text-white text-[11px] font-bold">
                              <ShieldAlert className="w-3.5 h-3.5" />
                              Human Action Required
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[11px] font-bold">
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              {isResolved ? 'Resolved' : 'Auto-Replied'}
                            </span>
                          )}
                          <span className="text-xs font-bold text-slate-900 dark:text-white">
                            {ticket.suiteName} · {ticket.guestCat || 'Boarding Guest'}
                          </span>
                        </div>
                        <span className="text-[11px] font-mono text-slate-400 tabular-nums">
                          {formatClockTime(ticket.createdAt)} · {formatRelativeTime(ticket.createdAt)}
                        </span>
                      </div>

                      <div className="text-xs text-slate-700 dark:text-slate-200 space-y-1">
                        <p className="font-semibold text-slate-900 dark:text-white">
                          Client ({ticket.clientEmail || 'No email'}): &ldquo;{ticket.inquiry}&rdquo;
                        </p>
                        {ticket.escalationReason && (
                          <p
                            className={`text-[11px] font-semibold ${
                              isEscalated
                                ? 'text-red-600 dark:text-red-400'
                                : 'text-slate-500 dark:text-slate-400'
                            }`}
                          >
                            Triage note ({Math.round((ticket.escalationProbability || 0) * 100)}%):{' '}
                            {ticket.escalationReason}
                          </p>
                        )}
                      </div>

                      <div className="rounded-xl bg-white dark:bg-[#161B22] border border-slate-200/80 dark:border-slate-800 p-3 text-xs text-slate-600 dark:text-slate-300 leading-relaxed whitespace-pre-wrap">
                        <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1">
                          Gemini Contextual Draft Reply
                        </span>
                        {ticket.draftReply}
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => openTicketReplyModal(ticket)}
                          className="min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#FC8019] hover:bg-[#E56E0C] text-white text-xs font-bold spring-press"
                        >
                          <Mail className="w-3.5 h-3.5" />
                          Send Reply via Gmail
                        </button>

                        {isEscalated && (
                          <button
                            type="button"
                            onClick={() => void resolveClientTicket(ticket.id)}
                            className="min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 text-xs font-bold spring-press"
                          >
                            <Check className="w-3.5 h-3.5" />
                            Mark Resolved
                          </button>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </div>
        </section>
      )}

      {/* MODE 3: Google Maps Grounding Lookup */}
      {mode === 'maps' && (
        <section className="space-y-4">
          <div className="bg-white dark:bg-[#161B22] rounded-2xl p-4 sm:p-5 border border-slate-200/80 dark:border-slate-800 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
                  Nearby Vets, Pharmacies &amp; Suppliers
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Powered by live Google Maps grounding with verified map links.
                </p>
              </div>

              <button
                type="button"
                onClick={requestLocation}
                disabled={locating}
                className={`min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold border spring-press ${
                  coords
                    ? 'bg-emerald-500/12 border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
                    : 'bg-slate-50 dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-[#FC8019]'
                }`}
              >
                <Navigation className="w-3.5 h-3.5" />
                {locating
                  ? 'Locating...'
                  : coords
                    ? `GPS Ready (${coords.latitude.toFixed(2)}, ${coords.longitude.toFixed(2)})`
                    : 'Use Store Location'}
              </button>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                void runMapsLookup();
              }}
              className="flex flex-col sm:flex-row gap-2"
            >
              <input
                type="text"
                value={mapsQuery}
                onChange={(e) => setMapsQuery(e.target.value)}
                placeholder="e.g., 24/7 emergency cat vet near Indiranagar, Bengaluru"
                className="flex-1 min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm focus:outline-none focus:ring-2 focus:ring-[#FC8019]"
              />
              <button
                type="submit"
                disabled={mapsLoading || !mapsQuery.trim()}
                className="min-h-[44px] inline-flex items-center justify-center gap-1.5 px-5 py-2.5 rounded-xl bg-[#FC8019] hover:bg-[#E56E0C] text-white text-xs font-bold whitespace-nowrap spring-press disabled:opacity-50"
              >
                {mapsLoading ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <MapPin className="w-4 h-4" />
                )}
                Search Maps
              </button>
            </form>

            <div className="flex flex-wrap gap-2">
              {MAPS_PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => runMapsLookup(preset)}
                  className="min-h-[34px] px-3 py-1 rounded-xl bg-slate-100 dark:bg-slate-800/80 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:text-[#FC8019] transition-colors spring-press"
                >
                  {preset}
                </button>
              ))}
            </div>
          </div>

          {mapsError && (
            <div className="rounded-2xl bg-red-500/10 border border-red-500/20 p-4 text-xs font-semibold text-red-700 dark:text-red-300">
              {mapsError}
            </div>
          )}

          {(mapsAnswer || mapsPlaces.length > 0) && (
            <div className="bg-white dark:bg-[#161B22] rounded-2xl p-5 border border-slate-200/80 dark:border-slate-800 space-y-4">
              {mapsAnswer && (
                <div className="text-sm text-slate-800 dark:text-slate-100 leading-relaxed whitespace-pre-wrap">
                  {mapsAnswer}
                </div>
              )}

              {mapsPlaces.length > 0 && (
                <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    Google Maps Sources ({mapsPlaces.length})
                  </h4>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {mapsPlaces.map((place, idx) => (
                      <a
                        key={`${place.uri}-${idx}`}
                        href={place.uri}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="group rounded-xl p-3.5 bg-slate-50 dark:bg-slate-900/70 border border-slate-200/80 dark:border-slate-800 hover:border-[#FC8019] transition-colors flex items-start justify-between gap-3"
                      >
                        <div className="min-w-0 space-y-1">
                          <p className="text-xs font-bold text-slate-900 dark:text-white group-hover:text-[#FC8019] truncate">
                            {place.title}
                          </p>
                          {place.snippet && (
                            <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-2">
                              {place.snippet}
                            </p>
                          )}
                        </div>
                        <ExternalLink className="w-4 h-4 text-slate-400 group-hover:text-[#FC8019] shrink-0 mt-0.5" />
                      </a>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </section>
      )}

      {/* MODE 4: Gemini Decision 1 Calibrated Incident Triage */}
      {mode === 'triage' && (
        <section className="space-y-4">
          <div className="bg-white dark:bg-[#161B22] rounded-2xl p-4 sm:p-5 border border-slate-200/80 dark:border-slate-800 space-y-4">
            <div>
              <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
                Calibrated Floor &amp; Boarding Triage
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Uses Gemini Decision 1 calibrated probabilities to score vet escalation, routing tier, and urgency rubric.
              </p>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                void runDecisionTriage();
              }}
              className="space-y-3"
            >
              <textarea
                rows={3}
                maxLength={1000}
                value={scenario}
                onChange={(e) => setScenario(e.target.value)}
                placeholder="Describe a cat boarding observation, supplier shortage, or floor incident..."
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm focus:outline-none focus:ring-2 focus:ring-[#FC8019]"
              />
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap gap-1.5">
                  {TRIAGE_PRESETS.map((preset, i) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => runDecisionTriage(preset)}
                      className="min-h-[32px] px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-[11px] font-semibold text-slate-600 dark:text-slate-300 hover:text-[#FC8019] spring-press"
                    >
                      Example {i + 1}
                    </button>
                  ))}
                </div>

                <button
                  type="submit"
                  disabled={triageLoading || !scenario.trim()}
                  className="min-h-[44px] inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-[#FC8019] hover:bg-[#E56E0C] text-white text-xs font-bold whitespace-nowrap spring-press disabled:opacity-50"
                >
                  {triageLoading ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Scale className="w-4 h-4" />
                  )}
                  Evaluate Triage
                </button>
              </div>
            </form>
          </div>

          {triageError && (
            <div className="rounded-2xl bg-red-500/10 border border-red-500/20 p-4 text-xs font-semibold text-red-700 dark:text-red-300">
              {triageError}
            </div>
          )}

          {triageResult && (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
              {/* Card 1: Vet Escalation */}
              <div className="bg-white dark:bg-[#161B22] rounded-2xl p-4 border border-slate-200/80 dark:border-slate-800 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    Vet Escalation
                  </span>
                  {triageResult.vetEscalation.recommended ? (
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md bg-red-500/15 text-red-600 dark:text-red-400 text-[11px] font-bold">
                      <ShieldAlert className="w-3.5 h-3.5" />
                      Call Vet
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[11px] font-bold">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Routine
                    </span>
                  )}
                </div>

                <div className="flex items-baseline gap-2">
                  <span className="text-3xl font-extrabold font-mono tabular-nums text-slate-900 dark:text-white">
                    {Math.round(triageResult.vetEscalation.probability * 100)}%
                  </span>
                  <span className="text-xs text-slate-500 dark:text-slate-400">
                    escalation probability
                  </span>
                </div>

                <div className="w-full h-2.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all ${
                      triageResult.vetEscalation.recommended ? 'bg-red-500' : 'bg-emerald-500'
                    }`}
                    style={{ width: `${Math.round(triageResult.vetEscalation.probability * 100)}%` }}
                  />
                </div>

                <p className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                  Confidence: {Math.round(triageResult.vetEscalation.confidence * 100)}%
                </p>
              </div>

              {/* Card 2: Recommended Hierarchy Owner */}
              <div className="bg-white dark:bg-[#161B22] rounded-2xl p-4 border border-slate-200/80 dark:border-slate-800 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    Hierarchy Owner
                  </span>
                  <span className="text-xs font-mono font-semibold text-slate-500 dark:text-slate-400 tabular-nums">
                    {Math.round(triageResult.assignedTier.confidence * 100)}% conf.
                  </span>
                </div>

                <p className="text-lg font-extrabold text-[#FC8019]">
                  {triageResult.assignedTier.label}
                </p>

                <div className="space-y-1.5 pt-1">
                  {Object.entries(triageResult.assignedTier.probabilities)
                    .sort(([, a], [, b]) => b - a)
                    .slice(0, 4)
                    .map(([tierKey, prob]) => (
                      <div key={tierKey} className="space-y-0.5">
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="font-semibold text-slate-700 dark:text-slate-300 capitalize">
                            {tierKey.replace(/_/g, ' ')}
                          </span>
                          <span className="font-mono tabular-nums text-slate-500">
                            {Math.round(prob * 100)}%
                          </span>
                        </div>
                        <div className="h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                          <div
                            className="h-full rounded-full bg-[#FC8019]"
                            style={{ width: `${Math.round(prob * 100)}%` }}
                          />
                        </div>
                      </div>
                    ))}
                </div>
              </div>

              {/* Card 3: Urgency Rubric */}
              <div className="bg-white dark:bg-[#161B22] rounded-2xl p-4 border border-slate-200/80 dark:border-slate-800 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    Urgency Rubric
                  </span>
                  <span className="inline-flex items-center gap-1 text-xs font-mono font-bold text-slate-700 dark:text-slate-200 tabular-nums">
                    <AlertTriangle className="w-3.5 h-3.5 text-[#FC8019]" />
                    {triageResult.urgencyScore.score.toFixed(2)} / {triageResult.urgencyScore.maxScore}
                  </span>
                </div>

                <div className="w-full h-2.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                  <div
                    className={`h-full rounded-full ${
                      triageResult.urgencyScore.normalized >= 0.66
                        ? 'bg-red-500'
                        : triageResult.urgencyScore.normalized >= 0.33
                          ? 'bg-amber-500'
                          : 'bg-emerald-500'
                    }`}
                    style={{ width: `${Math.round(triageResult.urgencyScore.normalized * 100)}%` }}
                  />
                </div>

                <p className="text-xs font-semibold text-slate-800 dark:text-slate-100 leading-relaxed">
                  {triageResult.urgencyScore.topLabel}
                </p>

                <p className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                  Rubric confidence: {Math.round(triageResult.urgencyScore.confidence * 100)}%
                </p>
              </div>
            </div>
          )}
        </section>
      )}

      {/* Gmail Send Confirmation Modal */}
      <BottomSheet
        open={gmailModalOpen}
        onClose={() => setGmailModalOpen(false)}
        title={activeTicketId ? 'Confirm Client Inquiry Reply' : 'Confirm Daily Pet-Parent Email'}
        subtitle="Review recipient and message before sending via Gmail"
      >
        <div className="space-y-3.5">
          <div>
            <label className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              Recipient Email
            </label>
            <input
              type="email"
              value={gmailTo}
              onChange={(e) => setGmailTo(e.target.value)}
              placeholder="pet.parent@example.com"
              className="mt-1 w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm focus:outline-none focus:ring-2 focus:ring-[#FC8019]"
            />
          </div>

          <div>
            <label className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              Subject
            </label>
            <input
              type="text"
              value={gmailSubject}
              onChange={(e) => setGmailSubject(e.target.value)}
              className="mt-1 w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm focus:outline-none focus:ring-2 focus:ring-[#FC8019]"
            />
          </div>

          <div>
            <label className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              Email Body
            </label>
            <textarea
              rows={6}
              value={gmailBody}
              onChange={(e) => setGmailBody(e.target.value)}
              className="mt-1 w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm focus:outline-none focus:ring-2 focus:ring-[#FC8019]"
            />
          </div>

          {gmailPhoto && (
            <p className="text-xs font-semibold text-emerald-600 dark:text-emerald-400">
              Latest captured suite photo will be attached automatically.
            </p>
          )}

          {!workspaceToken && (
            <div className="rounded-xl bg-amber-500/10 border border-amber-500/25 p-3 text-xs text-amber-800 dark:text-amber-300 flex items-center justify-between gap-2">
              <span>Connect Gmail to send this email directly from PawOps.</span>
              <button
                type="button"
                onClick={() => void signInWithGoogleAccount()}
                className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-amber-300 dark:border-amber-700 font-bold spring-press"
              >
                <LogIn className="w-3.5 h-3.5 text-[#FC8019]" />
                Sign In
              </button>
            </div>
          )}

          <div className="flex items-center gap-2 pt-1">
            <button
              type="button"
              onClick={() => setGmailModalOpen(false)}
              className="min-h-[44px] px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 spring-press"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleConfirmSendGmail}
              disabled={sendingGmail || !gmailTo.trim()}
              className="flex-1 min-h-[44px] inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#FC8019] hover:bg-[#E56E0C] text-white text-xs font-bold spring-press disabled:opacity-55"
            >
              {sendingGmail ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Send className="w-4 h-4" />
              )}
              {sendingGmail ? 'Sending via Gmail...' : 'Confirm & Send Email'}
            </button>
          </div>
        </div>
      </BottomSheet>
    </div>
  );
}
