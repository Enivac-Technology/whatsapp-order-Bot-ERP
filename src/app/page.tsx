"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  DollarSign,
  ShoppingCart,
  AlertTriangle,
  MessageCircle,
  ArrowRight,
  RefreshCw,
  TrendingUp,
  Users,
  Package,
  FileText,
  Clock,
  CheckCircle2,
  Bot,
  Plus,
  Layers,
  ArrowUpRight,
  ArrowDownLeft,
  Sparkles,
  BellRing,
  ShoppingBag,
  Megaphone,
  PauseCircle,
} from "lucide-react";
import { formatDate, formatDateTime, formatMoney } from "@/lib/format";
import {
  InvoiceStatusBadge,
  OrderStatusBadge,
  SourceBadge,
} from "@/components/StatusBadge";
import {
  ChannelMixCard,
  DailyPoint,
  OrderPipelineCard,
  RevenueOrdersChart,
  StatusBreakdownItem,
} from "@/components/DashboardCharts";

interface DashboardData {
  generatedAt: string;
  kpis: {
    totalRevenueCents: number;
    paidRevenueCents: number;
    unpaidInvoicesCents: number;
    unpaidInvoicesCount: number;
    overdueInvoicesCount: number;
    avgOrderValueCents: number;
    activeOrdersCount: number;
    deliveredOrdersCount: number;
    cancelledOrdersCount: number;
    whatsappOrdersCount: number;
    manualOrdersCount: number;
    whatsappRevenueCents: number;
    manualRevenueCents: number;
    totalOrdersCount: number;
    customersCount: number;
    productsCount: number;
    lowStockCount: number;
    outOfStockCount: number;
    inventoryValueCents: number;
    collectionRate: number;
    fulfillmentRate: number;
    activeSessionsCount: number;
    activeCartsCount: number;
    pausedSessionsCount: number;
    recentMessagesCount: number;
    inboundMessagesCount: number;
    outboundMessagesCount: number;
  };
  dailyTrend: DailyPoint[];
  statusBreakdown: StatusBreakdownItem[];
  topProducts: Array<{
    productId: number;
    sku: string;
    name: string;
    category: string;
    unitsSold: number;
    revenueCents: number;
    stockQty: number;
    unit: string;
  }>;
  topCustomers: Array<{
    id: number;
    name: string;
    phone: string;
    ordersCount: number;
    totalSpentCents: number;
    lastOrderAt: string;
  }>;
  categoryBreakdown: Array<{
    category: string;
    skuCount: number;
    stockUnits: number;
    valueCents: number;
  }>;
  recentMessages: Array<{
    id: number;
    phone: string;
    customerName: string | null;
    direction: "INBOUND" | "OUTBOUND";
    body: string;
    channel: "CLOUD_API" | "SIMULATOR";
    createdAt: string;
  }>;
  abandonedCarts: Array<{
    sessionId: number;
    phone: string;
    customerName: string;
    itemCount: number;
    totalCents: number;
    idleMinutes: number;
    isAbandoned: boolean;
    lastReminderAt: string | null;
  }>;
  pendingInvoices: Array<{
    id: number;
    invoiceNumber: string;
    orderNumber: string;
    customerName: string;
    totalCents: number;
    dueDate: string;
    isOverdue: boolean;
  }>;
  lowStockProducts: Array<{
    id: number;
    sku: string;
    name: string;
    category: string;
    priceCents: number;
    stockQty: number;
    lowStockThreshold: number;
    unit: string;
  }>;
  recentOrders: Array<{
    id: number;
    orderNumber: string;
    status: string;
    source: string;
    totalCents: number;
    createdAt: string;
    customerName: string;
    customerPhone: string;
    itemCount: number;
    invoiceStatus: string | null;
  }>;
}

const AVATAR_COLORS = [
  "bg-emerald-100 text-emerald-700",
  "bg-blue-100 text-blue-700",
  "bg-indigo-100 text-indigo-700",
  "bg-amber-100 text-amber-700",
  "bg-purple-100 text-purple-700",
];

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

function DashboardSkeleton() {
  return (
    <div className="space-y-6 animate-pulse">
      <div className="h-44 rounded-2xl bg-slate-200/80" />
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className="h-36 rounded-2xl bg-slate-200/70" />
        ))}
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 h-80 rounded-2xl bg-slate-200/70" />
        <div className="h-80 rounded-2xl bg-slate-200/70" />
      </div>
    </div>
  );
}

export default function DashboardPage() {
  const [data, setData] = useState<DashboardData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [orderFilter, setOrderFilter] = useState<
    "ALL" | "WHATSAPP" | "ERP_MANUAL" | "ACTIVE"
  >("ALL");
  const [remindingPhone, setRemindingPhone] = useState<string | null>(null);
  const [reminderNotice, setReminderNotice] = useState<string | null>(null);

  async function triggerCartReminder(phone: string) {
    setRemindingPhone(phone);
    setReminderNotice(null);
    try {
      const res = await fetch("/api/whatsapp/abandoned-carts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone }),
      });
      if (res.ok) {
        setReminderNotice(`Sent cart recovery reminder to ${phone}`);
        await load();
      }
    } finally {
      setRemindingPhone(null);
    }
  }

  async function load() {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/dashboard", { cache: "no-store" });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to load dashboard");
      setData(json);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load dashboard");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, []);

  const filteredOrders = useMemo(() => {
    if (!data) return [];
    if (orderFilter === "ALL") return data.recentOrders;
    if (orderFilter === "ACTIVE") {
      return data.recentOrders.filter(
        (o) => !["DELIVERED", "CANCELLED"].includes(o.status)
      );
    }
    return data.recentOrders.filter((o) => o.source === orderFilter);
  }, [data, orderFilter]);

  const maxProductRev = useMemo(() => {
    if (!data || data.topProducts.length === 0) return 1;
    return Math.max(1, ...data.topProducts.map((p) => p.revenueCents));
  }, [data]);

  return (
    <div className="space-y-6 pb-8">
      {/* Executive Hero Banner */}
      <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-slate-900 via-slate-900 to-emerald-950 text-white p-6 md:p-7 shadow-md border border-slate-800">
        {/* Decorative ambient glow */}
        <div className="pointer-events-none absolute -top-24 -right-24 w-72 h-72 rounded-full bg-emerald-500/20 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-24 left-1/3 w-64 h-64 rounded-full bg-teal-400/10 blur-3xl" />

        <div className="relative flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-full bg-emerald-500/15 border border-emerald-400/25 text-emerald-300 text-xs font-medium mb-3">
              <span className="relative flex h-2 w-2">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-400" />
              </span>
              Live ERP Command Center
              {data?.generatedAt && (
                <span className="text-emerald-200/70 font-normal">
                  • Updated {formatDateTime(data.generatedAt)}
                </span>
              )}
            </div>
            <h1 className="text-2xl md:text-3xl font-bold tracking-tight text-white">
              Operations &amp; WhatsApp Analytics
            </h1>
            <p className="text-sm text-slate-300 mt-1 max-w-2xl">
              Monitor real-time order-to-cash velocity, WhatsApp bot conversions,
              inventory health, and invoice collections in one unified view.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={load}
              disabled={loading}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-medium rounded-xl border border-white/15 bg-white/10 hover:bg-white/15 text-white backdrop-blur-xs transition-colors cursor-pointer disabled:opacity-60"
            >
              <RefreshCw
                className={`w-4 h-4 ${loading ? "animate-spin" : ""}`}
              />
              Refresh
            </button>
            <Link
              href="/orders"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-medium rounded-xl border border-white/15 bg-white/10 hover:bg-white/15 text-white backdrop-blur-xs transition-colors"
            >
              <Plus className="w-4 h-4" />
              Manage Orders
            </Link>
            <Link
              href="/whatsapp?tab=campaigns"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-medium rounded-xl border border-white/15 bg-white/10 hover:bg-white/15 text-white backdrop-blur-xs transition-colors"
            >
              <Megaphone className="w-4 h-4" />
              Broadcast
            </Link>
            <Link
              href="/whatsapp?tab=inbox"
              className="inline-flex items-center gap-2 px-4 py-2 text-xs sm:text-sm font-semibold rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 shadow-sm shadow-emerald-500/25 transition-colors"
            >
              <MessageCircle className="w-4 h-4" />
              WhatsApp Hub
              {data && data.kpis.pausedSessionsCount > 0 && (
                <span className="px-1.5 py-0.5 rounded-full bg-amber-300 text-slate-950 text-[10px] font-bold">
                  {data.kpis.pausedSessionsCount} handover
                </span>
              )}
            </Link>
          </div>
        </div>

        {/* Hero Summary Strip */}
        {data && (
          <div className="relative mt-6 pt-5 border-t border-white/10 grid grid-cols-2 md:grid-cols-4 gap-4">
            <div className="bg-white/5 rounded-xl px-4 py-3 border border-white/10">
              <div className="text-[11px] uppercase tracking-wider text-slate-400 font-medium">
                Avg Order Value
              </div>
              <div className="mt-1 text-lg font-bold tabular-nums text-white">
                {formatMoney(data.kpis.avgOrderValueCents)}
              </div>
            </div>
            <div className="bg-white/5 rounded-xl px-4 py-3 border border-white/10">
              <div className="text-[11px] uppercase tracking-wider text-slate-400 font-medium">
                Invoice Collection
              </div>
              <div className="mt-1 flex items-baseline gap-2">
                <span className="text-lg font-bold tabular-nums text-emerald-300">
                  {data.kpis.collectionRate}%
                </span>
                <span className="text-[11px] text-slate-400">
                  {data.kpis.unpaidInvoicesCount} unpaid
                </span>
              </div>
            </div>
            <div className="bg-white/5 rounded-xl px-4 py-3 border border-white/10">
              <div className="text-[11px] uppercase tracking-wider text-slate-400 font-medium">
                Fulfillment Rate
              </div>
              <div className="mt-1 flex items-baseline gap-2">
                <span className="text-lg font-bold tabular-nums text-sky-300">
                  {data.kpis.fulfillmentRate}%
                </span>
                <span className="text-[11px] text-slate-400">
                  {data.kpis.deliveredOrdersCount} delivered
                </span>
              </div>
            </div>
            <div className="bg-white/5 rounded-xl px-4 py-3 border border-white/10">
              <div className="text-[11px] uppercase tracking-wider text-slate-400 font-medium">
                Inventory Value
              </div>
              <div className="mt-1 text-lg font-bold tabular-nums text-white">
                {formatMoney(data.kpis.inventoryValueCents)}
              </div>
            </div>
          </div>
        )}
      </div>

      {error && (
        <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200 text-rose-800 text-sm flex items-start gap-3">
          <AlertTriangle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
          <div>
            <div className="font-semibold mb-0.5">
              Database Connection Required
            </div>
            <div>{error}</div>
          </div>
        </div>
      )}

      {loading && !data && <DashboardSkeleton />}

      {data && (
        <>
          {/* 4 Primary KPI Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {/* Total Revenue */}
            <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-xs hover:shadow-md hover:border-emerald-200 transition-all">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Total Revenue
                </span>
                <div className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
                  <DollarSign className="w-5 h-5" />
                </div>
              </div>
              <div className="mt-3 text-2xl font-bold tabular-nums text-slate-900">
                {formatMoney(data.kpis.totalRevenueCents)}
              </div>
              <div className="mt-3">
                <div className="flex items-center justify-between text-[11px] mb-1">
                  <span className="text-emerald-700 font-medium">
                    Paid: {formatMoney(data.kpis.paidRevenueCents)}
                  </span>
                  <span className="text-amber-700 font-medium">
                    Due: {formatMoney(data.kpis.unpaidInvoicesCents)}
                  </span>
                </div>
                <div className="h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
                  <div
                    style={{ width: `${data.kpis.collectionRate}%` }}
                    className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-teal-400"
                  />
                </div>
              </div>
            </div>

            {/* Active Orders */}
            <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-xs hover:shadow-md hover:border-blue-200 transition-all">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Active Orders
                </span>
                <div className="w-9 h-9 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center">
                  <ShoppingCart className="w-5 h-5" />
                </div>
              </div>
              <div className="mt-3 flex items-baseline gap-2">
                <span className="text-2xl font-bold tabular-nums text-slate-900">
                  {data.kpis.activeOrdersCount}
                </span>
                <span className="text-xs font-medium text-blue-600 bg-blue-50 px-2 py-0.5 rounded-full">
                  In progress
                </span>
              </div>
              <div className="mt-3 flex items-center justify-between text-xs text-slate-500 pt-2 border-t border-slate-100">
                <span>{data.kpis.totalOrdersCount} total orders</span>
                <span className="inline-flex items-center gap-1 text-slate-600 font-medium">
                  <Users className="w-3.5 h-3.5 text-slate-400" />
                  {data.kpis.customersCount} clients
                </span>
              </div>
            </div>

            {/* WhatsApp Bot Performance */}
            <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-xs hover:shadow-md hover:border-emerald-200 transition-all">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  WhatsApp Orders
                </span>
                <div className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
                  <Bot className="w-5 h-5" />
                </div>
              </div>
              <div className="mt-3 flex items-baseline gap-2">
                <span className="text-2xl font-bold tabular-nums text-emerald-700">
                  {data.kpis.whatsappOrdersCount}
                </span>
                <span className="text-xs font-medium text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full">
                  {formatMoney(data.kpis.whatsappRevenueCents)}
                </span>
              </div>
              <div className="mt-3 flex items-center justify-between text-xs text-slate-500 pt-2 border-t border-slate-100">
                <span>{data.kpis.activeSessionsCount} active sessions</span>
                <span className="text-emerald-700 font-medium">
                  {data.kpis.activeCartsCount} live cart
                  {data.kpis.activeCartsCount === 1 ? "" : "s"}
                </span>
              </div>
            </div>

            {/* Inventory Health */}
            <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-xs hover:shadow-md hover:border-amber-200 transition-all">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Stock Alerts
                </span>
                <div
                  className={`w-9 h-9 rounded-xl flex items-center justify-center ${
                    data.kpis.lowStockCount > 0
                      ? "bg-amber-50 text-amber-600"
                      : "bg-emerald-50 text-emerald-600"
                  }`}
                >
                  {data.kpis.lowStockCount > 0 ? (
                    <AlertTriangle className="w-5 h-5" />
                  ) : (
                    <CheckCircle2 className="w-5 h-5" />
                  )}
                </div>
              </div>
              <div className="mt-3 flex items-baseline gap-2">
                <span className="text-2xl font-bold tabular-nums text-slate-900">
                  {data.kpis.lowStockCount}
                </span>
                {data.kpis.outOfStockCount > 0 ? (
                  <span className="text-xs font-semibold text-rose-700 bg-rose-50 px-2 py-0.5 rounded-full">
                    {data.kpis.outOfStockCount} out of stock
                  </span>
                ) : (
                  <span className="text-xs font-medium text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full">
                    0 out of stock
                  </span>
                )}
              </div>
              <div className="mt-3 flex items-center justify-between text-xs text-slate-500 pt-2 border-t border-slate-100">
                <span>{data.kpis.productsCount} active SKUs</span>
                <Link
                  href="/products"
                  className="text-emerald-700 hover:text-emerald-800 font-medium inline-flex items-center gap-0.5"
                >
                  Inventory <ArrowRight className="w-3 h-3" />
                </Link>
              </div>
            </div>
          </div>

          {/* Analytics Row: 7-Day Chart + Channel Mix */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="lg:col-span-2">
              <RevenueOrdersChart data={data.dailyTrend} />
            </div>
            <ChannelMixCard
              whatsappOrders={data.kpis.whatsappOrdersCount}
              manualOrders={data.kpis.manualOrdersCount}
              whatsappRevenueCents={data.kpis.whatsappRevenueCents}
              manualRevenueCents={data.kpis.manualRevenueCents}
            />
          </div>

          {/* Order Fulfillment Pipeline */}
          <OrderPipelineCard
            items={data.statusBreakdown}
            totalOrders={data.kpis.totalOrdersCount}
          />

          {/* 3-Column Insights: Top Products, Top Customers, WhatsApp Bot Feed */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* Top Selling Products */}
            <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden flex flex-col">
              <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <div className="w-7 h-7 rounded-lg bg-indigo-50 text-indigo-600 flex items-center justify-center">
                    <TrendingUp className="w-4 h-4" />
                  </div>
                  <h2 className="font-semibold text-slate-900 text-sm">
                    Top Selling Products
                  </h2>
                </div>
                <Link
                  href="/products"
                  className="text-xs font-medium text-emerald-700 hover:text-emerald-800 inline-flex items-center gap-1"
                >
                  Catalog <ArrowRight className="w-3 h-3" />
                </Link>
              </div>
              <div className="p-5 space-y-4 flex-1">
                {data.topProducts.length === 0 ? (
                  <div className="py-8 text-center text-sm text-slate-400">
                    No product sales recorded yet.
                  </div>
                ) : (
                  data.topProducts.map((p, idx) => {
                    const barPct = Math.max(
                      8,
                      Math.round((p.revenueCents / maxProductRev) * 100)
                    );
                    return (
                      <div key={p.productId} className="space-y-1.5">
                        <div className="flex items-center justify-between gap-2 text-sm">
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="w-5 h-5 rounded-md bg-slate-100 text-slate-600 text-[11px] font-bold flex items-center justify-center shrink-0">
                              {idx + 1}
                            </span>
                            <div className="min-w-0">
                              <div className="font-medium text-slate-900 truncate">
                                {p.name}
                              </div>
                              <div className="text-[11px] text-slate-400">
                                {p.unitsSold} {p.unit} sold • {p.stockQty} in
                                stock
                              </div>
                            </div>
                          </div>
                          <div className="font-semibold text-slate-900 tabular-nums shrink-0">
                            {formatMoney(p.revenueCents)}
                          </div>
                        </div>
                        <div className="h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
                          <div
                            style={{ width: `${barPct}%` }}
                            className="h-full rounded-full bg-gradient-to-r from-indigo-500 to-sky-400"
                          />
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>

            {/* Top Customers */}
            <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden flex flex-col">
              <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <div className="w-7 h-7 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center">
                    <Users className="w-4 h-4" />
                  </div>
                  <h2 className="font-semibold text-slate-900 text-sm">
                    Top Customers
                  </h2>
                </div>
                <Link
                  href="/customers"
                  className="text-xs font-medium text-emerald-700 hover:text-emerald-800 inline-flex items-center gap-1"
                >
                  Directory <ArrowRight className="w-3 h-3" />
                </Link>
              </div>
              <div className="divide-y divide-slate-100 flex-1">
                {data.topCustomers.length === 0 ? (
                  <div className="p-8 text-center text-sm text-slate-400">
                    No customer orders yet.
                  </div>
                ) : (
                  data.topCustomers.map((c, idx) => (
                    <div
                      key={c.id}
                      className="px-5 py-3.5 flex items-center justify-between gap-3 hover:bg-slate-50/70 transition-colors"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div
                          className={`w-9 h-9 rounded-full font-bold text-xs flex items-center justify-center shrink-0 ${
                            AVATAR_COLORS[idx % AVATAR_COLORS.length]
                          }`}
                        >
                          {getInitials(c.name)}
                        </div>
                        <div className="min-w-0">
                          <div className="font-medium text-sm text-slate-900 truncate">
                            {c.name}
                          </div>
                          <div className="text-[11px] text-slate-400 truncate">
                            {c.phone} • {c.ordersCount} order
                            {c.ordersCount === 1 ? "" : "s"}
                          </div>
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <div className="font-semibold text-sm text-slate-900 tabular-nums">
                          {formatMoney(c.totalSpentCents)}
                        </div>
                        <div className="text-[10px] text-slate-400">
                          {formatDate(c.lastOrderAt)}
                        </div>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>

            {/* WhatsApp Bot Live Feed */}
            <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden flex flex-col">
              <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <div className="w-7 h-7 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center">
                    <MessageCircle className="w-4 h-4" />
                  </div>
                  <div>
                    <h2 className="font-semibold text-slate-900 text-sm">
                      WhatsApp Bot Feed
                    </h2>
                  </div>
                </div>
                <Link
                  href="/whatsapp"
                  className="text-xs font-medium text-emerald-700 hover:text-emerald-800 inline-flex items-center gap-1"
                >
                  Open Bot <ArrowRight className="w-3 h-3" />
                </Link>
              </div>
              <div className="divide-y divide-slate-100 flex-1">
                {data.recentMessages.length === 0 ? (
                  <div className="p-8 text-center text-sm text-slate-400">
                    <Sparkles className="w-6 h-6 text-emerald-400 mx-auto mb-2" />
                    No WhatsApp messages yet. Try the simulator!
                  </div>
                ) : (
                  data.recentMessages.map((msg) => (
                    <div
                      key={msg.id}
                      className="px-5 py-3 hover:bg-slate-50/70 transition-colors"
                    >
                      <div className="flex items-center justify-between gap-2 mb-1">
                        <div className="flex items-center gap-1.5 min-w-0">
                          {msg.direction === "INBOUND" ? (
                            <span className="inline-flex items-center justify-center w-4 h-4 rounded-full bg-blue-100 text-blue-700 shrink-0">
                              <ArrowDownLeft className="w-3 h-3" />
                            </span>
                          ) : (
                            <span className="inline-flex items-center justify-center w-4 h-4 rounded-full bg-emerald-100 text-emerald-700 shrink-0">
                              <ArrowUpRight className="w-3 h-3" />
                            </span>
                          )}
                          <span className="text-xs font-semibold text-slate-800 truncate">
                            {msg.customerName || msg.phone}
                          </span>
                          <span
                            className={`text-[10px] px-1.5 py-0.2 rounded font-medium ${
                              msg.channel === "CLOUD_API"
                                ? "bg-emerald-50 text-emerald-700"
                                : "bg-slate-100 text-slate-500"
                            }`}
                          >
                            {msg.channel === "CLOUD_API" ? "Cloud" : "Sim"}
                          </span>
                        </div>
                        <span className="text-[10px] text-slate-400 shrink-0">
                          {formatDateTime(msg.createdAt)}
                        </span>
                      </div>
                      <p className="text-xs text-slate-600 line-clamp-2 pl-5.5">
                        {msg.body}
                      </p>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>

          {/* Actionable Tables Row: Recent Orders + (Low Stock & Unpaid Invoices) */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* Recent Orders with Filter Tabs */}
            <div className="lg:col-span-2 bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden flex flex-col">
              <div className="px-5 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="font-semibold text-slate-900 text-base">
                    Recent Orders
                  </h2>
                  <p className="text-xs text-slate-500">
                    Latest transactions across WhatsApp &amp; ERP
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <div className="inline-flex items-center p-0.5 rounded-lg bg-slate-100 text-xs font-medium">
                    {(
                      [
                        { key: "ALL", label: "All" },
                        { key: "WHATSAPP", label: "WhatsApp" },
                        { key: "ERP_MANUAL", label: "Manual" },
                        { key: "ACTIVE", label: "Active" },
                      ] as const
                    ).map((tab) => (
                      <button
                        key={tab.key}
                        type="button"
                        onClick={() => setOrderFilter(tab.key)}
                        className={`px-2.5 py-1 rounded-md transition-all cursor-pointer ${
                          orderFilter === tab.key
                            ? "bg-white text-slate-900 shadow-xs"
                            : "text-slate-500 hover:text-slate-800"
                        }`}
                      >
                        {tab.label}
                      </button>
                    ))}
                  </div>
                  <Link
                    href="/orders"
                    className="text-xs font-medium text-emerald-700 hover:text-emerald-800 inline-flex items-center gap-1 ml-1"
                  >
                    All <ArrowRight className="w-3.5 h-3.5" />
                  </Link>
                </div>
              </div>

              <div className="overflow-x-auto flex-1">
                <table className="w-full text-sm">
                  <thead className="bg-slate-50/80 text-slate-500 text-[11px] uppercase tracking-wider">
                    <tr>
                      <th className="text-left px-5 py-3 font-semibold">
                        Order
                      </th>
                      <th className="text-left px-5 py-3 font-semibold">
                        Customer
                      </th>
                      <th className="text-left px-5 py-3 font-semibold">
                        Channel
                      </th>
                      <th className="text-left px-5 py-3 font-semibold">
                        Status
                      </th>
                      <th className="text-left px-5 py-3 font-semibold">
                        Invoice
                      </th>
                      <th className="text-right px-5 py-3 font-semibold">
                        Total
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredOrders.length === 0 ? (
                      <tr>
                        <td
                          colSpan={6}
                          className="px-5 py-10 text-center text-slate-400 text-sm"
                        >
                          No orders match this filter.
                        </td>
                      </tr>
                    ) : (
                      filteredOrders.map((o) => (
                        <tr
                          key={o.id}
                          className="hover:bg-slate-50/80 transition-colors"
                        >
                          <td className="px-5 py-3.5">
                            <div className="font-semibold text-slate-900">
                              {o.orderNumber}
                            </div>
                            <div className="text-xs text-slate-400">
                              {o.itemCount} item{o.itemCount === 1 ? "" : "s"} •{" "}
                              {formatDateTime(o.createdAt)}
                            </div>
                          </td>
                          <td className="px-5 py-3.5">
                            <div className="font-medium text-slate-800">
                              {o.customerName}
                            </div>
                            <div className="text-xs text-slate-400">
                              {o.customerPhone}
                            </div>
                          </td>
                          <td className="px-5 py-3.5">
                            <SourceBadge source={o.source} />
                          </td>
                          <td className="px-5 py-3.5">
                            <OrderStatusBadge status={o.status} />
                          </td>
                          <td className="px-5 py-3.5">
                            {o.invoiceStatus ? (
                              <InvoiceStatusBadge status={o.invoiceStatus} />
                            ) : (
                              <span className="text-xs text-slate-400">—</span>
                            )}
                          </td>
                          <td className="px-5 py-3.5 text-right font-semibold tabular-nums text-slate-900">
                            {formatMoney(o.totalCents)}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Right Stack: Low Stock Watch + Unpaid Invoices */}
            <div className="space-y-6">
              {/* Low Stock Watch */}
              <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
                <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <div className="w-7 h-7 rounded-lg bg-amber-50 text-amber-600 flex items-center justify-center">
                      <Package className="w-4 h-4" />
                    </div>
                    <h2 className="font-semibold text-slate-900 text-sm">
                      Low Stock Watch
                    </h2>
                  </div>
                  <Link
                    href="/products"
                    className="text-xs font-medium text-emerald-700 hover:text-emerald-800 inline-flex items-center gap-1"
                  >
                    Restock <ArrowRight className="w-3 h-3" />
                  </Link>
                </div>
                <div className="divide-y divide-slate-100">
                  {data.lowStockProducts.length === 0 ? (
                    <div className="p-6 text-center text-sm text-slate-400">
                      All active SKUs are above threshold.
                    </div>
                  ) : (
                    data.lowStockProducts.slice(0, 5).map((p) => {
                      const ratio =
                        p.lowStockThreshold > 0
                          ? Math.min(
                              100,
                              Math.round(
                                (p.stockQty / p.lowStockThreshold) * 100
                              )
                            )
                          : 0;
                      return (
                        <div key={p.id} className="px-5 py-3.5 space-y-2">
                          <div className="flex items-center justify-between gap-3">
                            <div className="min-w-0">
                              <div className="font-medium text-sm text-slate-900 truncate">
                                {p.name}
                              </div>
                              <div className="text-[11px] text-slate-400">
                                {p.sku} • {p.category} • Min{" "}
                                {p.lowStockThreshold}
                              </div>
                            </div>
                            <span
                              className={`shrink-0 px-2.5 py-0.5 rounded-full text-xs font-semibold tabular-nums ${
                                p.stockQty === 0
                                  ? "bg-rose-100 text-rose-700"
                                  : "bg-amber-100 text-amber-800"
                              }`}
                            >
                              {p.stockQty} {p.unit}
                            </span>
                          </div>
                          <div className="h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
                            <div
                              style={{ width: `${Math.max(4, ratio)}%` }}
                              className={`h-full rounded-full ${
                                p.stockQty === 0
                                  ? "bg-rose-500"
                                  : "bg-amber-400"
                              }`}
                            />
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>

              {/* Abandoned Cart Recovery Widget */}
              <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
                <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <div className="w-7 h-7 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center">
                      <ShoppingBag className="w-4 h-4" />
                    </div>
                    <div>
                      <h2 className="font-semibold text-slate-900 text-sm">
                        Cart Recovery
                      </h2>
                    </div>
                  </div>
                  <Link
                    href="/whatsapp?tab=abandoned"
                    className="text-xs font-medium text-emerald-700 hover:text-emerald-800 inline-flex items-center gap-1"
                  >
                    Manage <ArrowRight className="w-3 h-3" />
                  </Link>
                </div>

                {reminderNotice && (
                  <div className="px-4 py-2 bg-emerald-50 border-b border-emerald-100 text-emerald-800 text-xs">
                    ✓ {reminderNotice}
                  </div>
                )}

                {data.kpis.pausedSessionsCount > 0 && (
                  <Link
                    href="/whatsapp?tab=inbox"
                    className="px-4 py-2.5 bg-amber-50 border-b border-amber-100 text-amber-900 text-xs flex items-center justify-between hover:bg-amber-100/70 transition-colors"
                  >
                    <span className="inline-flex items-center gap-1.5 font-medium">
                      <PauseCircle className="w-3.5 h-3.5 text-amber-600" />
                      {data.kpis.pausedSessionsCount} chat
                      {data.kpis.pausedSessionsCount === 1 ? "" : "s"} awaiting
                      human agent
                    </span>
                    <span className="font-semibold">Open Inbox →</span>
                  </Link>
                )}

                <div className="divide-y divide-slate-100">
                  {data.abandonedCarts.length === 0 ? (
                    <div className="p-6 text-center text-sm text-slate-400">
                      No open or abandoned WhatsApp carts right now.
                    </div>
                  ) : (
                    data.abandonedCarts.map((c) => (
                      <div
                        key={c.sessionId}
                        className="px-5 py-3 flex items-center justify-between gap-3 hover:bg-slate-50/70 transition-colors"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="font-semibold text-sm text-slate-900 truncate">
                              {c.customerName}
                            </span>
                            {c.isAbandoned && (
                              <span className="text-[10px] font-semibold uppercase px-1.5 py-0.5 rounded bg-rose-100 text-rose-700 shrink-0">
                                &gt;2h
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-slate-400 mt-0.5">
                            {c.itemCount} item{c.itemCount === 1 ? "" : "s"} •{" "}
                            {formatMoney(c.totalCents)} •{" "}
                            {c.idleMinutes < 60
                              ? `${c.idleMinutes}m idle`
                              : `${Math.floor(c.idleMinutes / 60)}h idle`}
                          </div>
                        </div>
                        <button
                          type="button"
                          disabled={remindingPhone !== null}
                          onClick={() => triggerCartReminder(c.phone)}
                          className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-semibold disabled:opacity-50 cursor-pointer"
                        >
                          <BellRing className="w-3 h-3" />
                          {remindingPhone === c.phone ? "..." : "Remind"}
                        </button>
                      </div>
                    ))
                  )}
                </div>
              </div>

              {/* Pending & Overdue Invoices */}
              <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
                <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <div className="w-7 h-7 rounded-lg bg-rose-50 text-rose-600 flex items-center justify-center">
                      <FileText className="w-4 h-4" />
                    </div>
                    <div>
                      <h2 className="font-semibold text-slate-900 text-sm">
                        Unpaid Invoices
                      </h2>
                    </div>
                  </div>
                  <Link
                    href="/invoices"
                    className="text-xs font-medium text-emerald-700 hover:text-emerald-800 inline-flex items-center gap-1"
                  >
                    View all <ArrowRight className="w-3 h-3" />
                  </Link>
                </div>
                <div className="divide-y divide-slate-100">
                  {data.pendingInvoices.length === 0 ? (
                    <div className="p-6 text-center text-sm text-emerald-600 font-medium">
                      All invoices are settled!
                    </div>
                  ) : (
                    data.pendingInvoices.map((inv) => (
                      <div
                        key={inv.id}
                        className="px-5 py-3 flex items-center justify-between gap-3 hover:bg-slate-50/70 transition-colors"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="font-semibold text-sm text-slate-900">
                              {inv.invoiceNumber}
                            </span>
                            {inv.isOverdue && (
                              <span className="text-[10px] font-semibold uppercase px-1.5 py-0.5 rounded bg-rose-100 text-rose-700">
                                Overdue
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-slate-400 flex items-center gap-1 mt-0.5">
                            <span className="truncate">{inv.customerName}</span>
                            <span>•</span>
                            <Clock className="w-3 h-3 shrink-0" />
                            <span>Due {formatDate(inv.dueDate)}</span>
                          </div>
                        </div>
                        <div className="font-semibold text-sm text-slate-900 tabular-nums shrink-0">
                          {formatMoney(inv.totalCents)}
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Inventory Valuation by Category */}
          {data.categoryBreakdown.length > 0 && (
            <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-5">
              <div className="flex items-center justify-between mb-4">
                <div className="flex items-center gap-2">
                  <div className="w-7 h-7 rounded-lg bg-slate-100 text-slate-700 flex items-center justify-center">
                    <Layers className="w-4 h-4" />
                  </div>
                  <div>
                    <h2 className="font-semibold text-slate-900 text-sm">
                      Inventory by Category
                    </h2>
                    <p className="text-xs text-slate-500">
                      Stock units and valuation across active product lines
                    </p>
                  </div>
                </div>
                <Link
                  href="/products"
                  className="text-xs font-medium text-emerald-700 hover:text-emerald-800 inline-flex items-center gap-1"
                >
                  Manage SKUs <ArrowRight className="w-3 h-3" />
                </Link>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3">
                {data.categoryBreakdown.map((cat) => (
                  <div
                    key={cat.category}
                    className="rounded-xl border border-slate-100 bg-slate-50/70 p-3.5 hover:border-slate-200 transition-colors"
                  >
                    <div className="flex items-center justify-between text-xs font-semibold text-slate-800">
                      <span className="truncate">{cat.category}</span>
                      <span className="text-[11px] font-medium text-slate-500 bg-white px-2 py-0.5 rounded-full border border-slate-200/80">
                        {cat.skuCount} SKU{cat.skuCount === 1 ? "" : "s"}
                      </span>
                    </div>
                    <div className="mt-2 flex items-baseline justify-between">
                      <span className="text-base font-bold text-slate-900 tabular-nums">
                        {formatMoney(cat.valueCents)}
                      </span>
                      <span className="text-xs text-slate-500 tabular-nums">
                        {cat.stockUnits.toLocaleString()} units
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
