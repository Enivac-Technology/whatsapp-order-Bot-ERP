"use client";

import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  Send,
  RefreshCw,
  Inbox,
  Bot,
  ShoppingBag,
  Megaphone,
  PauseCircle,
  PlayCircle,
  UserCheck,
  Sparkles,
  Clock,
  CheckCircle2,
  Search,
  BellRing,
  Users,
} from "lucide-react";
import { formatDateTime, formatMoney } from "@/lib/format";

type TabKey = "inbox" | "simulator" | "abandoned" | "campaigns";

interface QuickButton {
  id: string;
  title: string;
}

interface MessageRow {
  id: number;
  phone: string;
  direction: "INBOUND" | "OUTBOUND";
  body: string;
  payloadJson?: {
    buttons?: QuickButton[];
    orderNumber?: string;
    invoiceNumber?: string;
    senderRole?: "BOT" | "AGENT" | "CAMPAIGN" | "SYSTEM";
    campaignId?: number;
    trackingUrl?: string;
  } | null;
  channel: string;
  createdAt: string;
}

interface CustomerItem {
  id: number;
  name: string;
  phone: string;
}

interface InboxThread {
  phone: string;
  customerName: string;
  customerId: number | null;
  botPaused: boolean;
  pausedBy: string;
  handoverReason: string;
  state: string;
  cartItemCount: number;
  lastMessageBody: string;
  lastMessageDirection: "INBOUND" | "OUTBOUND" | null;
  lastMessageAt: string;
  messageCount: number;
}

interface AbandonedCartRow {
  sessionId: number;
  phone: string;
  customerName: string;
  state: string;
  items: Array<{
    productId: number;
    sku: string;
    name: string;
    qty: number;
    unitPriceCents: number;
    lineTotalCents: number;
  }>;
  itemCount: number;
  totalCents: number;
  idleMinutes: number;
  isAbandoned: boolean;
  updatedAt: string;
  lastReminderAt: string | null;
}

interface SegmentStat {
  key: string;
  label: string;
  description: string;
  count: number;
}

interface CampaignRow {
  id: number;
  name: string;
  segment: string;
  messageTemplate: string;
  recipientCount: number;
  sentCount: number;
  createdAt: string;
}

const CAMPAIGN_TEMPLATES = [
  {
    label: "Back in Stock",
    name: "Back in Stock Alert",
    segment: "WHATSAPP_ACTIVE",
    text: "Hi {{name}}! 🎉 Our most popular items are freshly restocked and ready for immediate dispatch. Reply 'catalog' or tell us what you need to reserve yours today!",
  },
  {
    label: "Seasonal Promo",
    name: "VIP Seasonal Discount",
    segment: "VIP",
    text: "Hi {{name}} 🌟 As a valued VIP customer, enjoy priority dispatch on your next order this week! Just reply with what you'd like to order and we'll pack it right away.",
  },
  {
    label: "New Arrivals",
    name: "New Product Launch",
    segment: "ALL",
    text: "Hi {{name}}! ✨ We just added exciting new products to our catalog. Tap Browse Catalog below or reply 'catalog' to explore what's new.",
  },
  {
    label: "Win-Back",
    name: "Customer Win-Back",
    segment: "INACTIVE",
    text: "Hi {{name}}, we miss you! 👋 Need a restock? Simply reply with the items you need (e.g. 'Send 2 boxes to my usual address') and our AI Order Bot will handle the rest.",
  },
];

function SenderRolePill({
  direction,
  role,
}: {
  direction: "INBOUND" | "OUTBOUND";
  role?: "BOT" | "AGENT" | "CAMPAIGN" | "SYSTEM";
}) {
  if (direction === "INBOUND") return null;
  if (role === "AGENT") {
    return (
      <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-semibold bg-amber-100 text-amber-800 mb-1">
        <UserCheck className="w-2.5 h-2.5" />
        Human Agent
      </span>
    );
  }
  if (role === "CAMPAIGN") {
    return (
      <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-semibold bg-purple-100 text-purple-800 mb-1">
        <Megaphone className="w-2.5 h-2.5" />
        Campaign
      </span>
    );
  }
  if (role === "SYSTEM") {
    return (
      <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-semibold bg-sky-100 text-sky-800 mb-1">
        <BellRing className="w-2.5 h-2.5" />
        Auto Notification
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-semibold bg-emerald-100 text-emerald-800 mb-1">
      <Bot className="w-2.5 h-2.5" />
      AI Bot
    </span>
  );
}

function formatIdleTime(minutes: number): string {
  if (minutes < 1) return "Just now";
  if (minutes < 60) return `${minutes}m ago`;
  const hrs = Math.floor(minutes / 60);
  const mins = minutes % 60;
  if (hrs < 24) return mins > 0 ? `${hrs}h ${mins}m ago` : `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  return `${days}d ${hrs % 24}h ago`;
}

function WhatsAppHubInner() {
  const searchParams = useSearchParams();
  const initialTabParam = searchParams.get("tab") as TabKey | null;
  const initialPhone = searchParams.get("phone") || "+94771234567";

  const [activeTab, setActiveTab] = useState<TabKey>(
    initialTabParam &&
      ["inbox", "simulator", "abandoned", "campaigns"].includes(initialTabParam)
      ? initialTabParam
      : "simulator"
  );

  // Simulator state
  const [simPhone, setSimPhone] = useState(initialPhone);
  const [customPhone, setCustomPhone] = useState(initialPhone);
  const [simMessages, setSimMessages] = useState<MessageRow[]>([]);
  const [simBotPaused, setSimBotPaused] = useState(false);
  const [customers, setCustomers] = useState<CustomerItem[]>([]);
  const [simInput, setSimInput] = useState("");
  const [simSending, setSimSending] = useState(false);
  const simScrollRef = useRef<HTMLDivElement>(null);

  // Live Inbox state
  const [inboxThreads, setInboxThreads] = useState<InboxThread[]>([]);
  const [inboxPhone, setInboxPhone] = useState<string | null>(null);
  const [inboxMessages, setInboxMessages] = useState<MessageRow[]>([]);
  const [inboxSearch, setInboxSearch] = useState("");
  const [agentInput, setAgentInput] = useState("");
  const [inboxBusy, setInboxBusy] = useState(false);
  const [pausedCount, setPausedCount] = useState(0);
  const inboxScrollRef = useRef<HTMLDivElement>(null);

  // Abandoned Carts state
  const [carts, setCarts] = useState<AbandonedCartRow[]>([]);
  const [abandonedOnly, setAbandonedOnly] = useState(false);
  const [potentialRevenue, setPotentialRevenue] = useState(0);
  const [abandonedCount, setAbandonedCount] = useState(0);
  const [remindingPhone, setRemindingPhone] = useState<string | null>(null);

  // Campaigns state
  const [campaigns, setCampaigns] = useState<CampaignRow[]>([]);
  const [segmentStats, setSegmentStats] = useState<SegmentStat[]>([]);
  const [campName, setCampName] = useState("");
  const [campSegment, setCampSegment] = useState("ALL");
  const [campTemplate, setCampTemplate] = useState(
    "Hi {{name}}! 🎉 Check out our latest stock updates. Reply 'catalog' or tell us what you'd like to order!"
  );
  const [launchingCamp, setLaunchingCamp] = useState(false);

  const [banner, setBanner] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const loadSimulator = useCallback(async (targetPhone: string) => {
    try {
      const res = await fetch(
        `/api/whatsapp/simulate?phone=${encodeURIComponent(targetPhone)}`,
        { cache: "no-store" }
      );
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to load simulator");
      setSimMessages(json.messages || []);
      setCustomers(json.customers || []);
      setSimBotPaused(Boolean(json.session?.botPaused));
    } catch (err) {
      setBanner({
        type: "error",
        text: err instanceof Error ? err.message : "Failed to load simulator",
      });
    }
  }, []);

  const loadInbox = useCallback(async (targetPhone?: string | null) => {
    try {
      const qs = targetPhone
        ? `?phone=${encodeURIComponent(targetPhone)}`
        : "";
      const res = await fetch(`/api/whatsapp/inbox${qs}`, {
        cache: "no-store",
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to load inbox");
      setInboxThreads(json.threads || []);
      setInboxPhone(json.activePhone || null);
      setInboxMessages(json.messages || []);
      setPausedCount(json.pausedCount || 0);
    } catch (err) {
      setBanner({
        type: "error",
        text: err instanceof Error ? err.message : "Failed to load inbox",
      });
    }
  }, []);

  const loadAbandoned = useCallback(async () => {
    try {
      const res = await fetch(
        `/api/whatsapp/abandoned-carts?thresholdMinutes=120`,
        { cache: "no-store" }
      );
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to load carts");
      setCarts(json.carts || []);
      setPotentialRevenue(json.potentialRevenueCents || 0);
      setAbandonedCount(json.abandonedCount || 0);
    } catch (err) {
      setBanner({
        type: "error",
        text: err instanceof Error ? err.message : "Failed to load carts",
      });
    }
  }, []);

  const loadCampaigns = useCallback(async () => {
    try {
      const res = await fetch("/api/whatsapp/campaigns", { cache: "no-store" });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to load campaigns");
      setCampaigns(json.campaigns || []);
      setSegmentStats(json.segmentStats || []);
    } catch (err) {
      setBanner({
        type: "error",
        text: err instanceof Error ? err.message : "Failed to load campaigns",
      });
    }
  }, []);

  useEffect(() => {
    loadSimulator(simPhone);
  }, [simPhone, loadSimulator]);

  useEffect(() => {
    loadInbox(inboxPhone);
    loadAbandoned();
    loadCampaigns();
  }, [loadInbox, loadAbandoned, loadCampaigns]);

  useEffect(() => {
    if (simScrollRef.current) {
      simScrollRef.current.scrollTop = simScrollRef.current.scrollHeight;
    }
  }, [simMessages]);

  useEffect(() => {
    if (inboxScrollRef.current) {
      inboxScrollRef.current.scrollTop = inboxScrollRef.current.scrollHeight;
    }
  }, [inboxMessages]);

  async function sendSimMessage(text: string, buttonId?: string) {
    if (!text.trim() && !buttonId) return;
    setSimSending(true);
    setBanner(null);
    try {
      const res = await fetch("/api/whatsapp/simulate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone: simPhone, text, buttonId }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to send");
      setSimMessages(json.messages || []);
      setSimBotPaused(Boolean(json.session?.botPaused ?? json.paused));
      setSimInput("");
      loadInbox(inboxPhone);
      loadAbandoned();
    } catch (err) {
      setBanner({
        type: "error",
        text: err instanceof Error ? err.message : "Failed to send message",
      });
    } finally {
      setSimSending(false);
    }
  }

  async function toggleBotPause(phone: string, nextPaused: boolean) {
    setInboxBusy(true);
    setBanner(null);
    try {
      const res = await fetch("/api/whatsapp/inbox", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "toggle_pause",
          phone,
          botPaused: nextPaused,
          reason: nextPaused ? "Paused by staff in Live Inbox" : "",
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to update handover");
      await loadInbox(phone);
      if (phone === simPhone) setSimBotPaused(nextPaused);
      setBanner({
        type: "success",
        text: nextPaused
          ? `Bot paused for ${phone}. You can now reply directly as a human agent.`
          : `Bot resumed for ${phone}. Automated ordering is active again.`,
      });
    } catch (err) {
      setBanner({
        type: "error",
        text: err instanceof Error ? err.message : "Action failed",
      });
    } finally {
      setInboxBusy(false);
    }
  }

  async function sendAgentReply(e: React.FormEvent) {
    e.preventDefault();
    if (!inboxPhone || !agentInput.trim()) return;
    setInboxBusy(true);
    setBanner(null);
    try {
      const res = await fetch("/api/whatsapp/inbox", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "send_agent_reply",
          phone: inboxPhone,
          text: agentInput.trim(),
          pauseBot: true,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to send reply");
      setInboxMessages(json.messages || []);
      setAgentInput("");
      await loadInbox(inboxPhone);
      if (inboxPhone === simPhone) loadSimulator(simPhone);
    } catch (err) {
      setBanner({
        type: "error",
        text: err instanceof Error ? err.message : "Failed to send reply",
      });
    } finally {
      setInboxBusy(false);
    }
  }

  async function sendCartReminder(phones: string[]) {
    if (!phones.length) return;
    setRemindingPhone(phones.length === 1 ? phones[0] : "ALL");
    setBanner(null);
    try {
      const res = await fetch("/api/whatsapp/abandoned-carts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phones }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to send reminder");
      setBanner({
        type: "success",
        text: `Sent cart recovery reminder to ${json.sentCount} customer${
          json.sentCount === 1 ? "" : "s"
        }!`,
      });
      await loadAbandoned();
      loadSimulator(simPhone);
      loadInbox(inboxPhone);
    } catch (err) {
      setBanner({
        type: "error",
        text: err instanceof Error ? err.message : "Failed to send reminder",
      });
    } finally {
      setRemindingPhone(null);
    }
  }

  async function launchCampaign(e: React.FormEvent) {
    e.preventDefault();
    if (!campName.trim() || !campTemplate.trim()) return;
    setLaunchingCamp(true);
    setBanner(null);
    try {
      const res = await fetch("/api/whatsapp/campaigns", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: campName.trim(),
          segment: campSegment,
          messageTemplate: campTemplate.trim(),
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to launch campaign");
      setBanner({
        type: "success",
        text: `Campaign "${campName}" delivered to ${json.sentCount} recipient${
          json.sentCount === 1 ? "" : "s"
        }!`,
      });
      setCampName("");
      await loadCampaigns();
      loadInbox(inboxPhone);
      loadSimulator(simPhone);
    } catch (err) {
      setBanner({
        type: "error",
        text: err instanceof Error ? err.message : "Failed to launch campaign",
      });
    } finally {
      setLaunchingCamp(false);
    }
  }

  const activeThread = inboxThreads.find((t) => t.phone === inboxPhone) ?? null;
  const filteredThreads = inboxThreads.filter(
    (t) =>
      t.customerName.toLowerCase().includes(inboxSearch.toLowerCase()) ||
      t.phone.includes(inboxSearch)
  );
  const displayedCarts = abandonedOnly
    ? carts.filter((c) => c.isAbandoned)
    : carts;
  const selectedSegmentStat = segmentStats.find((s) => s.key === campSegment);

  return (
    <div className="space-y-6 pb-8">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            WhatsApp Engagement Hub
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            AI natural language ordering, live human handover inbox, abandoned
            cart recovery, and targeted broadcast campaigns.
          </p>
        </div>
        <button
          onClick={() => {
            loadSimulator(simPhone);
            loadInbox(inboxPhone);
            loadAbandoned();
            loadCampaigns();
          }}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 cursor-pointer"
        >
          <RefreshCw className="w-4 h-4" />
          Sync All
        </button>
      </div>

      {/* Navigation Tabs */}
      <div className="flex flex-wrap items-center gap-2 p-1.5 bg-white rounded-2xl border border-slate-200/80 shadow-xs">
        {[
          {
            key: "inbox" as TabKey,
            label: "Live Inbox & Handover",
            icon: Inbox,
            badge: pausedCount > 0 ? `${pausedCount} paused` : undefined,
            badgeColor: "bg-amber-100 text-amber-800",
          },
          {
            key: "simulator" as TabKey,
            label: "AI Bot Simulator",
            icon: Bot,
            badge: "NLP",
            badgeColor: "bg-emerald-100 text-emerald-700",
          },
          {
            key: "abandoned" as TabKey,
            label: "Abandoned Carts",
            icon: ShoppingBag,
            badge: carts.length > 0 ? `${carts.length}` : undefined,
            badgeColor: "bg-rose-100 text-rose-700",
          },
          {
            key: "campaigns" as TabKey,
            label: "Broadcast Campaigns",
            icon: Megaphone,
            badge: campaigns.length > 0 ? `${campaigns.length}` : undefined,
            badgeColor: "bg-indigo-100 text-indigo-700",
          },
        ].map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => setActiveTab(tab.key)}
              className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-medium transition-all cursor-pointer ${
                active
                  ? "bg-slate-900 text-white shadow-xs"
                  : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{tab.label}</span>
              {tab.badge && (
                <span
                  className={`text-[10px] font-semibold px-1.5 py-0.5 rounded-full ${
                    active ? "bg-white/20 text-white" : tab.badgeColor
                  }`}
                >
                  {tab.badge}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {banner && (
        <div
          className={`p-3.5 rounded-xl text-sm flex items-center justify-between gap-3 border ${
            banner.type === "success"
              ? "bg-emerald-50 border-emerald-200 text-emerald-800"
              : "bg-rose-50 border-rose-200 text-rose-800"
          }`}
        >
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{banner.text}</span>
          </div>
          <button
            onClick={() => setBanner(null)}
            className="text-xs font-semibold opacity-70 hover:opacity-100"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* TAB 1: LIVE INBOX & HUMAN AGENT HANDOVER */}
      {activeTab === "inbox" && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 h-[680px]">
          {/* Conversations List */}
          <div className="lg:col-span-4 bg-white rounded-2xl border border-slate-200 shadow-xs flex flex-col overflow-hidden">
            <div className="p-3.5 border-b border-slate-100 space-y-2.5">
              <div className="flex items-center justify-between">
                <h2 className="font-semibold text-sm text-slate-900">
                  Conversations ({inboxThreads.length})
                </h2>
                {pausedCount > 0 && (
                  <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800">
                    {pausedCount} awaiting human
                  </span>
                )}
              </div>
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  value={inboxSearch}
                  onChange={(e) => setInboxSearch(e.target.value)}
                  placeholder="Search name or phone..."
                  className="w-full pl-8 pr-3 py-1.5 text-xs rounded-lg border border-slate-200 focus:outline-none focus:border-emerald-500"
                />
              </div>
            </div>

            <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
              {filteredThreads.length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-400">
                  No conversations yet. Test a chat in the AI Bot Simulator!
                </div>
              ) : (
                filteredThreads.map((t) => {
                  const selected = t.phone === inboxPhone;
                  return (
                    <button
                      key={t.phone}
                      type="button"
                      onClick={() => {
                        setInboxPhone(t.phone);
                        loadInbox(t.phone);
                      }}
                      className={`w-full text-left px-4 py-3.5 transition-colors cursor-pointer ${
                        selected
                          ? "bg-emerald-50/70 border-l-3 border-emerald-600"
                          : "hover:bg-slate-50"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-sm text-slate-900 truncate">
                          {t.customerName}
                        </span>
                        <span className="text-[10px] text-slate-400 shrink-0">
                          {formatDateTime(t.lastMessageAt)}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-500 font-mono mt-0.5">
                        {t.phone}
                      </div>
                      <div className="text-xs text-slate-600 truncate mt-1">
                        {t.lastMessageBody || "No messages yet"}
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5 mt-2">
                        {t.botPaused ? (
                          <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800">
                            <PauseCircle className="w-3 h-3" />
                            Human Handover
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-[10px] font-medium px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700">
                            <Bot className="w-3 h-3" />
                            Bot Active
                          </span>
                        )}
                        {t.cartItemCount > 0 && (
                          <span className="text-[10px] font-medium px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700">
                            🛒 {t.cartItemCount} in cart
                          </span>
                        )}
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </div>

          {/* Active Thread & Staff Reply Composer */}
          <div className="lg:col-span-8 bg-white rounded-2xl border border-slate-200 shadow-xs flex flex-col overflow-hidden">
            {!activeThread ? (
              <div className="flex-1 flex flex-col items-center justify-center text-slate-400 text-sm p-8">
                <Inbox className="w-8 h-8 mb-2 text-slate-300" />
                Select a conversation to inspect messages or take over from the
                bot.
              </div>
            ) : (
              <>
                <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-slate-900">
                        {activeThread.customerName}
                      </span>
                      <span className="text-xs font-mono text-slate-500">
                        {activeThread.phone}
                      </span>
                    </div>
                    {activeThread.botPaused && activeThread.handoverReason && (
                      <div className="text-[11px] text-amber-700 mt-0.5">
                        Handover note: {activeThread.handoverReason}
                      </div>
                    )}
                  </div>

                  <button
                    type="button"
                    disabled={inboxBusy}
                    onClick={() =>
                      toggleBotPause(activeThread.phone, !activeThread.botPaused)
                    }
                    className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50 ${
                      activeThread.botPaused
                        ? "bg-emerald-600 hover:bg-emerald-700 text-white"
                        : "bg-amber-500 hover:bg-amber-600 text-white"
                    }`}
                  >
                    {activeThread.botPaused ? (
                      <>
                        <PlayCircle className="w-4 h-4" />
                        Resume AI Bot
                      </>
                    ) : (
                      <>
                        <PauseCircle className="w-4 h-4" />
                        Pause Bot &amp; Take Over
                      </>
                    )}
                  </button>
                </div>

                <div
                  ref={inboxScrollRef}
                  className="flex-1 overflow-y-auto p-4 space-y-3 bg-[#efeae2]"
                >
                  {inboxMessages.map((m) => {
                    const isCustomer = m.direction === "INBOUND";
                    return (
                      <div
                        key={m.id}
                        className={`flex flex-col ${
                          isCustomer ? "items-start" : "items-end"
                        }`}
                      >
                        <div
                          className={`max-w-[80%] rounded-2xl px-3.5 py-2.5 text-sm shadow-xs whitespace-pre-wrap leading-relaxed ${
                            isCustomer
                              ? "bg-white text-slate-900 rounded-tl-none"
                              : m.payloadJson?.senderRole === "AGENT"
                              ? "bg-amber-50 border border-amber-200 text-slate-900 rounded-tr-none"
                              : "bg-[#d9fdd3] text-slate-900 rounded-tr-none"
                          }`}
                        >
                          <SenderRolePill
                            direction={m.direction}
                            role={m.payloadJson?.senderRole}
                          />
                          <div>{m.body}</div>
                          <div className="text-[10px] text-slate-400 text-right mt-1">
                            {formatDateTime(m.createdAt)}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>

                <form
                  onSubmit={sendAgentReply}
                  className="p-3.5 bg-white border-t border-slate-200 space-y-2"
                >
                  <div className="flex items-center justify-between text-[11px] text-slate-500 px-1">
                    <span>
                      {activeThread.botPaused
                        ? "Bot is paused — you are replying directly as a human agent."
                        : "Sending a reply will automatically pause the bot for this customer."}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      value={agentInput}
                      onChange={(e) => setAgentInput(e.target.value)}
                      placeholder={`Reply to ${activeThread.customerName} as Human Agent...`}
                      className="flex-1 px-4 py-2.5 text-sm rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-amber-500/30 focus:border-amber-500"
                    />
                    <button
                      type="submit"
                      disabled={inboxBusy || !agentInput.trim()}
                      className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold disabled:opacity-50 cursor-pointer"
                    >
                      <Send className="w-4 h-4" />
                      Send
                    </button>
                  </div>
                </form>
              </>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: AI BOT SIMULATOR */}
      {activeTab === "simulator" && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-7 bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden flex flex-col h-[680px]">
            <div className="bg-emerald-700 text-white px-4 py-3 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <img
                  src="/enivac-icon.svg"
                  alt="Enivac Bot ERP"
                  className="w-9 h-9 rounded-full shadow-xs shrink-0"
                />
                <div>
                  <div className="font-semibold text-sm flex items-center gap-2">
                    Enivac AI Order Bot
                    {simBotPaused && (
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-400 text-slate-950 font-bold">
                        PAUSED (HANDOVER)
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] text-emerald-100">
                    Simulating as {simPhone}
                  </div>
                </div>
              </div>
              <select
                value={simPhone}
                onChange={(e) => {
                  setSimPhone(e.target.value);
                  setCustomPhone(e.target.value);
                }}
                className="text-xs bg-emerald-800 text-white border border-emerald-600 rounded-lg px-2 py-1.5 focus:outline-none"
              >
                {customers.map((c) => (
                  <option key={c.id} value={c.phone}>
                    {c.name} ({c.phone})
                  </option>
                ))}
                {!customers.some((c) => c.phone === simPhone) && (
                  <option value={simPhone}>Custom ({simPhone})</option>
                )}
              </select>
            </div>

            {simBotPaused && (
              <div className="px-4 py-2 bg-amber-50 border-b border-amber-200 text-amber-900 text-xs flex items-center justify-between gap-2">
                <span>
                  Human Agent Handover is active — bot auto-replies are paused.
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setInboxPhone(simPhone);
                    setActiveTab("inbox");
                    loadInbox(simPhone);
                  }}
                  className="font-semibold underline hover:text-amber-950 cursor-pointer"
                >
                  Reply in Live Inbox →
                </button>
              </div>
            )}

            <div
              ref={simScrollRef}
              className="flex-1 overflow-y-auto p-4 space-y-3 bg-[#efeae2]"
            >
              {simMessages.length === 0 && (
                <div className="text-center my-10">
                  <div className="inline-block bg-white/90 text-slate-600 text-xs px-4 py-2 rounded-full shadow-xs">
                    Try typing naturally, e.g.{" "}
                    <strong>&ldquo;Send 2 coffee to my usual address&rdquo;</strong>{" "}
                    or <strong>catalog</strong>!
                  </div>
                </div>
              )}

              {simMessages.map((m) => {
                const isCustomer = m.direction === "INBOUND";
                return (
                  <div
                    key={m.id}
                    className={`flex flex-col ${
                      isCustomer ? "items-end" : "items-start"
                    }`}
                  >
                    <div
                      className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 text-sm shadow-xs whitespace-pre-wrap leading-relaxed ${
                        isCustomer
                          ? "bg-[#d9fdd3] text-slate-900 rounded-tr-none"
                          : "bg-white text-slate-900 rounded-tl-none"
                      }`}
                    >
                      <SenderRolePill
                        direction={m.direction}
                        role={m.payloadJson?.senderRole}
                      />
                      <div>{m.body}</div>
                      <div className="text-[10px] text-slate-400 text-right mt-1">
                        {formatDateTime(m.createdAt)}
                      </div>
                    </div>

                    {!isCustomer &&
                      m.payloadJson?.buttons &&
                      m.payloadJson.buttons.length > 0 && (
                        <div className="flex flex-wrap gap-1.5 mt-1.5 max-w-[85%]">
                          {m.payloadJson.buttons.map((btn) => (
                            <button
                              key={btn.id}
                              disabled={simSending}
                              onClick={() => sendSimMessage(btn.title, btn.id)}
                              className="px-3 py-1.5 rounded-xl bg-white hover:bg-emerald-50 text-emerald-700 border border-emerald-200 text-xs font-semibold shadow-xs transition-colors cursor-pointer"
                            >
                              {btn.title}
                            </button>
                          ))}
                        </div>
                      )}
                  </div>
                );
              })}
            </div>

            <div className="px-3 py-2 bg-slate-100 border-t border-slate-200 flex flex-wrap gap-1.5">
              {[
                "hi",
                "catalog",
                "cart",
                "checkout",
                "orders",
                "talk to a human agent",
              ].map((cmd) => (
                <button
                  key={cmd}
                  type="button"
                  disabled={simSending}
                  onClick={() => sendSimMessage(cmd)}
                  className="px-2.5 py-1 rounded-full bg-white border border-slate-200 hover:border-emerald-400 text-[11px] font-mono text-slate-700 cursor-pointer"
                >
                  {cmd}
                </button>
              ))}
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                sendSimMessage(simInput);
              }}
              className="p-3 bg-white border-t border-slate-200 flex items-center gap-2"
            >
              <input
                type="text"
                placeholder="Type naturally (e.g. 'Send 3 boxes of filters to my usual address')..."
                value={simInput}
                onChange={(e) => setSimInput(e.target.value)}
                className="flex-1 px-4 py-2.5 text-sm rounded-full border border-slate-200 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500"
              />
              <button
                type="submit"
                disabled={simSending || !simInput.trim()}
                className="w-10 h-10 rounded-full bg-emerald-600 hover:bg-emerald-700 text-white flex items-center justify-center disabled:opacity-50 cursor-pointer"
              >
                <Send className="w-4 h-4" />
              </button>
            </form>
          </div>

          {/* Right Column: AI NLP Prompts & Phone Switcher */}
          <div className="lg:col-span-5 space-y-5">
            <div className="bg-gradient-to-br from-slate-900 to-emerald-950 text-white rounded-2xl p-5 space-y-3 shadow-sm">
              <div className="flex items-center gap-2 text-emerald-300 text-xs font-semibold uppercase tracking-wider">
                <Sparkles className="w-4 h-4" />
                AI Natural Language Ordering
              </div>
              <p className="text-xs text-slate-300 leading-relaxed">
                Customers don&apos;t need to remember SKU codes. They can type
                plain sentences—our hybrid AI + smart parser matches products,
                quantities, and delivery addresses automatically.
              </p>
              <div className="space-y-2 pt-1">
                {[
                  "Send 2 coffee and 1 mug to my usual address",
                  "I need 3 filters and 2 hoses",
                  "Order 1 espresso beans deliver to 42 Main St, Colombo",
                  "Can I speak to a human agent?",
                ].map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    disabled={simSending}
                    onClick={() => sendSimMessage(prompt)}
                    className="w-full text-left px-3 py-2 rounded-xl bg-white/10 hover:bg-white/15 border border-white/10 text-xs text-emerald-50 transition-colors cursor-pointer"
                  >
                    &ldquo;{prompt}&rdquo;
                  </button>
                ))}
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
              <h2 className="font-semibold text-sm text-slate-900">
                Test as a New Phone Number
              </h2>
              <p className="text-xs text-slate-500">
                Enter any phone number to simulate a brand-new WhatsApp buyer.
                The bot will auto-register them in ERP Customers.
              </p>
              <div className="flex gap-2">
                <input
                  value={customPhone}
                  onChange={(e) => setCustomPhone(e.target.value)}
                  placeholder="+14155550123"
                  className="flex-1 px-3 py-2 text-sm font-mono rounded-lg border border-slate-200"
                />
                <button
                  type="button"
                  onClick={() => setSimPhone(customPhone)}
                  className="px-3.5 py-2 text-xs font-semibold rounded-lg bg-slate-900 text-white hover:bg-slate-800 cursor-pointer"
                >
                  Switch
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: ABANDONED CART RECOVERY */}
      {activeTab === "abandoned" && (
        <div className="space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="bg-white rounded-2xl border border-slate-200 p-5">
              <div className="text-xs font-semibold uppercase text-slate-500">
                Active WhatsApp Carts
              </div>
              <div className="mt-2 text-2xl font-bold text-slate-900 tabular-nums">
                {carts.length}
              </div>
              <div className="text-xs text-slate-400 mt-0.5">
                Sessions with unpurchased items
              </div>
            </div>
            <div className="bg-white rounded-2xl border border-slate-200 p-5">
              <div className="text-xs font-semibold uppercase text-slate-500">
                Abandoned (&gt; 2 Hours)
              </div>
              <div className="mt-2 text-2xl font-bold text-rose-600 tabular-nums">
                {abandonedCount}
              </div>
              <div className="text-xs text-slate-400 mt-0.5">
                Ready for automated nudge
              </div>
            </div>
            <div className="bg-white rounded-2xl border border-slate-200 p-5">
              <div className="text-xs font-semibold uppercase text-slate-500">
                Recoverable Value
              </div>
              <div className="mt-2 text-2xl font-bold text-emerald-700 tabular-nums">
                {formatMoney(potentialRevenue)}
              </div>
              <div className="text-xs text-slate-400 mt-0.5">
                Subtotal across open carts
              </div>
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <h2 className="font-semibold text-slate-900 text-base">
                  Open &amp; Abandoned Carts
                </h2>
                <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={abandonedOnly}
                    onChange={(e) => setAbandonedOnly(e.target.checked)}
                    className="rounded border-slate-300"
                  />
                  Only show idle &gt; 2h
                </label>
              </div>
              {displayedCarts.length > 0 && (
                <button
                  type="button"
                  disabled={remindingPhone !== null}
                  onClick={() =>
                    sendCartReminder(displayedCarts.map((c) => c.phone))
                  }
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold disabled:opacity-50 cursor-pointer"
                >
                  <BellRing className="w-3.5 h-3.5" />
                  {remindingPhone === "ALL"
                    ? "Sending..."
                    : `Remind All (${displayedCarts.length})`}
                </button>
              )}
            </div>

            {displayedCarts.length === 0 ? (
              <div className="p-10 text-center text-sm text-slate-400">
                No {abandonedOnly ? "abandoned (>2h)" : "active"} WhatsApp carts
                right now. Add items in the AI Bot Simulator to test recovery!
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {displayedCarts.map((cart) => (
                  <div
                    key={cart.sessionId}
                    className="p-5 flex flex-wrap items-start justify-between gap-4 hover:bg-slate-50/70 transition-colors"
                  >
                    <div className="space-y-2 min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-slate-900">
                          {cart.customerName}
                        </span>
                        <span className="text-xs font-mono text-slate-500">
                          {cart.phone}
                        </span>
                        {cart.isAbandoned ? (
                          <span className="text-[10px] font-semibold uppercase px-2 py-0.5 rounded-full bg-rose-100 text-rose-700">
                            Abandoned ({formatIdleTime(cart.idleMinutes)})
                          </span>
                        ) : (
                          <span className="text-[10px] font-semibold uppercase px-2 py-0.5 rounded-full bg-amber-100 text-amber-800">
                            Active ({formatIdleTime(cart.idleMinutes)})
                          </span>
                        )}
                      </div>

                      <div className="flex flex-wrap gap-2">
                        {cart.items.map((item) => (
                          <span
                            key={item.productId}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-100 text-xs text-slate-700"
                          >
                            <span className="font-medium">{item.name}</span>
                            <span className="text-slate-500">× {item.qty}</span>
                            <span className="font-semibold text-slate-900">
                              {formatMoney(item.lineTotalCents)}
                            </span>
                          </span>
                        ))}
                      </div>

                      {cart.lastReminderAt && (
                        <div className="text-[11px] text-emerald-700 flex items-center gap-1">
                          <Clock className="w-3 h-3" />
                          Last reminded {formatDateTime(cart.lastReminderAt)}
                        </div>
                      )}
                    </div>

                    <div className="flex items-center gap-4 shrink-0">
                      <div className="text-right">
                        <div className="text-xs text-slate-400">Cart Value</div>
                        <div className="text-base font-bold text-slate-900 tabular-nums">
                          {formatMoney(cart.totalCents)}
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={remindingPhone !== null}
                        onClick={() => sendCartReminder([cart.phone])}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold disabled:opacity-50 cursor-pointer"
                      >
                        <BellRing className="w-3.5 h-3.5" />
                        {remindingPhone === cart.phone
                          ? "Sending..."
                          : "Send Reminder"}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 4: BROADCAST & PROMO CAMPAIGNS */}
      {activeTab === "campaigns" && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Campaign Composer */}
          <form
            onSubmit={launchCampaign}
            className="lg:col-span-7 bg-white rounded-2xl border border-slate-200 shadow-xs p-5 space-y-5"
          >
            <div>
              <h2 className="font-semibold text-base text-slate-900">
                Create Broadcast Campaign
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Send targeted WhatsApp promos, back-in-stock alerts, or new
                arrival announcements. Use{" "}
                <code className="px-1 py-0.5 rounded bg-slate-100 text-slate-700">
                  {"{{name}}"}
                </code>{" "}
                to personalize each message.
              </p>
            </div>

            {/* Quick Presets */}
            <div className="space-y-1.5">
              <div className="text-xs font-semibold text-slate-600">
                Quick Templates
              </div>
              <div className="flex flex-wrap gap-2">
                {CAMPAIGN_TEMPLATES.map((tpl) => (
                  <button
                    key={tpl.label}
                    type="button"
                    onClick={() => {
                      setCampName(tpl.name);
                      setCampSegment(tpl.segment);
                      setCampTemplate(tpl.text);
                    }}
                    className="px-3 py-1.5 rounded-lg bg-slate-50 hover:bg-emerald-50 border border-slate-200 hover:border-emerald-300 text-xs font-medium text-slate-700 hover:text-emerald-800 transition-colors cursor-pointer"
                  >
                    {tpl.label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1.5">
                Campaign Name *
              </label>
              <input
                required
                value={campName}
                onChange={(e) => setCampName(e.target.value)}
                placeholder="e.g. Weekend Flash Sale — 15% Off"
                className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 focus:outline-none focus:border-emerald-500"
              />
            </div>

            {/* Target Segment Selector */}
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-2">
                Target Customer Segment *
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {segmentStats.map((seg) => {
                  const selected = campSegment === seg.key;
                  return (
                    <button
                      key={seg.key}
                      type="button"
                      onClick={() => setCampSegment(seg.key)}
                      className={`text-left p-3 rounded-xl border transition-all cursor-pointer ${
                        selected
                          ? "border-emerald-500 bg-emerald-50/70 ring-1 ring-emerald-500"
                          : "border-slate-200 hover:border-slate-300 bg-white"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-xs text-slate-900">
                          {seg.label}
                        </span>
                        <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-full bg-slate-100 text-slate-700">
                          <Users className="w-3 h-3" />
                          {seg.count}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-500 mt-1">
                        {seg.description}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1.5">
                WhatsApp Message *
              </label>
              <textarea
                required
                rows={4}
                value={campTemplate}
                onChange={(e) => setCampTemplate(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 focus:outline-none focus:border-emerald-500"
              />
            </div>

            {/* Live Preview */}
            <div className="rounded-xl bg-[#efeae2] p-4">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 mb-2">
                Live WhatsApp Preview
              </div>
              <div className="bg-white rounded-2xl rounded-tl-none px-3.5 py-2.5 text-sm text-slate-800 shadow-xs max-w-md whitespace-pre-wrap">
                {campTemplate.replace(/\{\{\s*name\s*\}\}/gi, "Alex Morgan")}
              </div>
            </div>

            <div className="flex items-center justify-between pt-2">
              <div className="text-xs text-slate-500">
                Will deliver to{" "}
                <strong className="text-slate-900">
                  {selectedSegmentStat?.count ?? 0}
                </strong>{" "}
                recipient{(selectedSegmentStat?.count ?? 0) === 1 ? "" : "s"}
              </div>
              <button
                type="submit"
                disabled={
                  launchingCamp || (selectedSegmentStat?.count ?? 0) === 0
                }
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold shadow-xs disabled:opacity-50 cursor-pointer"
              >
                <Megaphone className="w-4 h-4" />
                {launchingCamp ? "Broadcasting..." : "Send Broadcast"}
              </button>
            </div>
          </form>

          {/* Past Campaign History */}
          <div className="lg:col-span-5 bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100">
              <h2 className="font-semibold text-sm text-slate-900">
                Recent Campaigns ({campaigns.length})
              </h2>
            </div>
            <div className="divide-y divide-slate-100">
              {campaigns.length === 0 ? (
                <div className="p-8 text-center text-sm text-slate-400">
                  No campaigns sent yet. Launch your first promo broadcast on
                  the left!
                </div>
              ) : (
                campaigns.map((c) => (
                  <div key={c.id} className="p-4 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-sm text-slate-900">
                        {c.name}
                      </span>
                      <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700">
                        {c.segment}
                      </span>
                    </div>
                    <p className="text-xs text-slate-600 line-clamp-2">
                      {c.messageTemplate}
                    </p>
                    <div className="flex items-center justify-between text-[11px] text-slate-400 pt-1">
                      <span className="text-emerald-700 font-medium">
                        ✓ {c.sentCount} / {c.recipientCount} delivered
                      </span>
                      <span>{formatDateTime(c.createdAt)}</span>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function WhatsAppPage() {
  return (
    <Suspense
      fallback={
        <div className="p-8 text-sm text-slate-500">
          Loading WhatsApp Engagement Hub...
        </div>
      }
    >
      <WhatsAppHubInner />
    </Suspense>
  );
}
