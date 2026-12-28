"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  DollarSign,
  ShoppingCart,
  AlertTriangle,
  MessageCircle,
  ArrowRight,
  RefreshCw,
} from "lucide-react";
import { formatDateTime, formatMoney } from "@/lib/format";
import { OrderStatusBadge, SourceBadge } from "@/components/StatusBadge";

interface DashboardData {
  kpis: {
    totalRevenueCents: number;
    activeOrdersCount: number;
    whatsappOrdersCount: number;
    totalOrdersCount: number;
    customersCount: number;
    productsCount: number;
    lowStockCount: number;
    unpaidInvoicesCents: number;
  };
  lowStockProducts: Array<{
    id: number;
    sku: string;
    name: string;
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
  }>;
}

export default function DashboardPage() {
  const [data, setData] = useState<DashboardData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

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

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            ERP Overview
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Real-time orders, inventory levels, invoices, and WhatsApp bot activity.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={load}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-sm font-medium rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </button>
          <Link
            href="/whatsapp"
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white shadow-sm"
          >
            <MessageCircle className="w-4 h-4" />
            Open WhatsApp Simulator
          </Link>
        </div>
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-sm">
          <div className="font-semibold mb-1">Database Connection Required</div>
          <div>{error}</div>
        </div>
      )}

      {data && (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs">
              <div className="flex items-center justify-between text-slate-500 text-xs font-medium uppercase">
                <span>Total Revenue</span>
                <DollarSign className="w-4 h-4 text-emerald-600" />
              </div>
              <div className="mt-2 text-2xl font-bold tabular-nums text-slate-900">
                {formatMoney(data.kpis.totalRevenueCents)}
              </div>
              <div className="mt-1 text-xs text-slate-500">
                Unpaid invoices: {formatMoney(data.kpis.unpaidInvoicesCents)}
              </div>
            </div>

            <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs">
              <div className="flex items-center justify-between text-slate-500 text-xs font-medium uppercase">
                <span>Active Orders</span>
                <ShoppingCart className="w-4 h-4 text-blue-600" />
              </div>
              <div className="mt-2 text-2xl font-bold tabular-nums text-slate-900">
                {data.kpis.activeOrdersCount}
              </div>
              <div className="mt-1 text-xs text-slate-500">
                {data.kpis.totalOrdersCount} total orders across {data.kpis.customersCount} customers
              </div>
            </div>

            <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs">
              <div className="flex items-center justify-between text-slate-500 text-xs font-medium uppercase">
                <span>WhatsApp Orders</span>
                <MessageCircle className="w-4 h-4 text-emerald-600" />
              </div>
              <div className="mt-2 text-2xl font-bold tabular-nums text-emerald-700">
                {data.kpis.whatsappOrdersCount}
              </div>
              <div className="mt-1 text-xs text-slate-500">
                Automated via Order Bot
              </div>
            </div>

            <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs">
              <div className="flex items-center justify-between text-slate-500 text-xs font-medium uppercase">
                <span>Low Stock Alerts</span>
                <AlertTriangle
                  className={`w-4 h-4 ${
                    data.kpis.lowStockCount > 0
                      ? "text-amber-500"
                      : "text-slate-400"
                  }`}
                />
              </div>
              <div className="mt-2 text-2xl font-bold tabular-nums text-slate-900">
                {data.kpis.lowStockCount}
              </div>
              <div className="mt-1 text-xs text-slate-500">
                Out of {data.kpis.productsCount} active SKUs
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="lg:col-span-2 bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
                <h2 className="font-semibold text-slate-900">Recent Orders</h2>
                <Link
                  href="/orders"
                  className="text-xs font-medium text-emerald-700 hover:text-emerald-800 inline-flex items-center gap-1"
                >
                  View all <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-slate-50 text-slate-500 text-xs uppercase">
                    <tr>
                      <th className="text-left px-5 py-3 font-medium">Order</th>
                      <th className="text-left px-5 py-3 font-medium">Customer</th>
                      <th className="text-left px-5 py-3 font-medium">Source</th>
                      <th className="text-left px-5 py-3 font-medium">Status</th>
                      <th className="text-right px-5 py-3 font-medium">Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {data.recentOrders.length === 0 ? (
                      <tr>
                        <td
                          colSpan={5}
                          className="px-5 py-8 text-center text-slate-400"
                        >
                          No orders yet. Try placing one in the WhatsApp Simulator!
                        </td>
                      </tr>
                    ) : (
                      data.recentOrders.map((o) => (
                        <tr key={o.id} className="hover:bg-slate-50/80">
                          <td className="px-5 py-3.5">
                            <div className="font-semibold text-slate-900">
                              {o.orderNumber}
                            </div>
                            <div className="text-xs text-slate-400">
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
                          <td className="px-5 py-3.5 text-right font-semibold tabular-nums">
                            {formatMoney(o.totalCents)}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
                <h2 className="font-semibold text-slate-900">Low Stock Watch</h2>
                <Link
                  href="/products"
                  className="text-xs font-medium text-emerald-700 hover:text-emerald-800 inline-flex items-center gap-1"
                >
                  Restock <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              </div>
              <div className="divide-y divide-slate-100">
                {data.lowStockProducts.length === 0 ? (
                  <div className="p-6 text-center text-sm text-slate-400">
                    All products are well-stocked.
                  </div>
                ) : (
                  data.lowStockProducts.map((p) => (
                    <div
                      key={p.id}
                      className="px-5 py-3.5 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <div className="font-medium text-sm text-slate-900 truncate">
                          {p.name}
                        </div>
                        <div className="text-xs text-slate-400">
                          SKU: {p.sku} • Min {p.lowStockThreshold}
                        </div>
                      </div>
                      <span
                        className={`shrink-0 px-2.5 py-1 rounded-full text-xs font-semibold ${
                          p.stockQty === 0
                            ? "bg-rose-100 text-rose-700"
                            : "bg-amber-100 text-amber-800"
                        }`}
                      >
                        {p.stockQty} {p.unit}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
