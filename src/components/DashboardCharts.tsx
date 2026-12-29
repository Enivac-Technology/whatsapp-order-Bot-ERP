"use client";

import { useState } from "react";
import { formatMoney } from "@/lib/format";

export interface DailyPoint {
  dateKey: string;
  label: string;
  revenueCents: number;
  ordersCount: number;
  whatsappCount: number;
  manualCount: number;
}

export interface StatusBreakdownItem {
  status: string;
  count: number;
  totalCents: number;
}

export function RevenueOrdersChart({ data }: { data: DailyPoint[] }) {
  const [mode, setMode] = useState<"revenue" | "orders">("revenue");
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const total7dRevenue = data.reduce((acc, d) => acc + d.revenueCents, 0);
  const total7dOrders = data.reduce((acc, d) => acc + d.ordersCount, 0);
  const total7dWa = data.reduce((acc, d) => acc + d.whatsappCount, 0);

  const maxVal = Math.max(
    1,
    ...data.map((d) => (mode === "revenue" ? d.revenueCents : d.ordersCount))
  );

  return (
    <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-5 flex flex-col justify-between">
      <div className="flex flex-wrap items-start justify-between gap-3 mb-5">
        <div>
          <h2 className="font-semibold text-slate-900 text-base">
            7-Day Performance Trend
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            {mode === "revenue"
              ? `${formatMoney(total7dRevenue)} generated in the last 7 days`
              : `${total7dOrders} orders (${total7dWa} via WhatsApp Bot) in the last 7 days`}
          </p>
        </div>

        <div className="inline-flex items-center p-0.5 rounded-lg bg-slate-100 border border-slate-200/80 text-xs font-medium">
          <button
            type="button"
            onClick={() => setMode("revenue")}
            className={`px-3 py-1.5 rounded-md transition-all ${
              mode === "revenue"
                ? "bg-white text-slate-900 shadow-xs"
                : "text-slate-500 hover:text-slate-800"
            }`}
          >
            Revenue
          </button>
          <button
            type="button"
            onClick={() => setMode("orders")}
            className={`px-3 py-1.5 rounded-md transition-all ${
              mode === "orders"
                ? "bg-white text-slate-900 shadow-xs"
                : "text-slate-500 hover:text-slate-800"
            }`}
          >
            Orders
          </button>
        </div>
      </div>

      {/* Chart Area */}
      <div className="relative h-56 flex items-end gap-2 sm:gap-4 pt-8 pb-2 px-1">
        {/* Horizontal dashed grid lines */}
        <div className="pointer-events-none absolute inset-x-0 top-8 bottom-8 flex flex-col justify-between">
          {[0, 1, 2, 3].map((i) => (
            <div
              key={i}
              className="border-t border-dashed border-slate-100 w-full"
            />
          ))}
        </div>

        {data.map((d, idx) => {
          const isHovered = hoveredIdx === idx;
          const shortDay = d.label.split(",")[0];
          const shortDate = d.label.split(",")[1]?.trim() ?? "";

          if (mode === "revenue") {
            const pct =
              d.revenueCents > 0
                ? Math.max(8, Math.round((d.revenueCents / maxVal) * 100))
                : 3;

            return (
              <div
                key={d.dateKey}
                onMouseEnter={() => setHoveredIdx(idx)}
                onMouseLeave={() => setHoveredIdx(null)}
                className="relative flex-1 flex flex-col items-center h-full justify-end group cursor-pointer"
              >
                {/* Hover Tooltip */}
                {isHovered && (
                  <div className="absolute -top-2 z-20 -translate-y-full bg-slate-900 text-white text-[11px] rounded-lg px-2.5 py-1.5 shadow-lg whitespace-nowrap pointer-events-none">
                    <div className="font-semibold">{d.label}</div>
                    <div className="text-emerald-300 font-medium tabular-nums">
                      {formatMoney(d.revenueCents)}
                    </div>
                    <div className="text-slate-300 text-[10px]">
                      {d.ordersCount} order{d.ordersCount === 1 ? "" : "s"}
                    </div>
                  </div>
                )}

                <div className="w-full max-w-[44px] h-40 flex items-end justify-center relative z-10">
                  <div
                    style={{ height: `${pct}%` }}
                    className={`w-full rounded-t-lg transition-all duration-300 ${
                      d.revenueCents === 0
                        ? "bg-slate-100"
                        : isHovered
                        ? "bg-gradient-to-t from-emerald-600 to-teal-400 shadow-md shadow-emerald-500/20"
                        : "bg-gradient-to-t from-emerald-600/90 to-emerald-400/90"
                    }`}
                  />
                </div>

                <div className="mt-2 text-center leading-tight">
                  <div
                    className={`text-[11px] font-semibold ${
                      isHovered ? "text-emerald-700" : "text-slate-600"
                    }`}
                  >
                    {shortDay}
                  </div>
                  <div className="text-[10px] text-slate-400 hidden sm:block">
                    {shortDate}
                  </div>
                </div>
              </div>
            );
          }

          // Orders stacked mode (WhatsApp + Manual)
          const totalPct =
            d.ordersCount > 0
              ? Math.max(10, Math.round((d.ordersCount / maxVal) * 100))
              : 3;
          const waShare =
            d.ordersCount > 0
              ? Math.round((d.whatsappCount / d.ordersCount) * 100)
              : 0;
          const manualShare = 100 - waShare;

          return (
            <div
              key={d.dateKey}
              onMouseEnter={() => setHoveredIdx(idx)}
              onMouseLeave={() => setHoveredIdx(null)}
              className="relative flex-1 flex flex-col items-center h-full justify-end group cursor-pointer"
            >
              {isHovered && (
                <div className="absolute -top-2 z-20 -translate-y-full bg-slate-900 text-white text-[11px] rounded-lg px-2.5 py-1.5 shadow-lg whitespace-nowrap pointer-events-none">
                  <div className="font-semibold">{d.label}</div>
                  <div className="text-emerald-300">
                    WhatsApp: {d.whatsappCount}
                  </div>
                  <div className="text-indigo-300">Manual: {d.manualCount}</div>
                </div>
              )}

              <div className="w-full max-w-[44px] h-40 flex items-end justify-center relative z-10">
                {d.ordersCount === 0 ? (
                  <div className="w-full h-[3%] rounded-t-lg bg-slate-100" />
                ) : (
                  <div
                    style={{ height: `${totalPct}%` }}
                    className="w-full rounded-t-lg overflow-hidden flex flex-col justify-end transition-all duration-300"
                  >
                    {manualShare > 0 && (
                      <div
                        style={{ height: `${manualShare}%` }}
                        className={`w-full transition-colors ${
                          isHovered ? "bg-indigo-500" : "bg-indigo-400"
                        }`}
                      />
                    )}
                    {waShare > 0 && (
                      <div
                        style={{ height: `${waShare}%` }}
                        className={`w-full transition-colors ${
                          isHovered ? "bg-emerald-500" : "bg-emerald-500/90"
                        }`}
                      />
                    )}
                  </div>
                )}
              </div>

              <div className="mt-2 text-center leading-tight">
                <div
                  className={`text-[11px] font-semibold ${
                    isHovered ? "text-emerald-700" : "text-slate-600"
                  }`}
                >
                  {shortDay}
                </div>
                <div className="text-[10px] text-slate-400 hidden sm:block">
                  {shortDate}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Legend */}
      <div className="mt-3 pt-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
        {mode === "revenue" ? (
          <div className="flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-sm bg-emerald-500 inline-block" />
            <span>Daily Gross Revenue (excl. cancelled)</span>
          </div>
        ) : (
          <div className="flex items-center gap-4">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-emerald-500 inline-block" />
              WhatsApp Bot
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-indigo-400 inline-block" />
              ERP Manual
            </span>
          </div>
        )}
        <span className="text-[11px] text-slate-400">Hover bars for details</span>
      </div>
    </div>
  );
}

export function ChannelMixCard({
  whatsappOrders,
  manualOrders,
  whatsappRevenueCents,
  manualRevenueCents,
}: {
  whatsappOrders: number;
  manualOrders: number;
  whatsappRevenueCents: number;
  manualRevenueCents: number;
}) {
  const totalOrders = whatsappOrders + manualOrders;
  const waOrderPct =
    totalOrders > 0 ? Math.round((whatsappOrders / totalOrders) * 100) : 0;
  const manualOrderPct = totalOrders > 0 ? 100 - waOrderPct : 0;

  const radius = 44;
  const circumference = 2 * Math.PI * radius;
  const waStroke = (waOrderPct / 100) * circumference;

  return (
    <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-5 flex flex-col justify-between">
      <div>
        <h2 className="font-semibold text-slate-900 text-base">
          Order Channel Mix
        </h2>
        <p className="text-xs text-slate-500 mt-0.5">
          WhatsApp automation vs manual ERP entry
        </p>
      </div>

      <div className="my-5 flex items-center justify-center gap-6">
        <div className="relative w-28 h-28 shrink-0">
          <svg
            viewBox="0 0 110 110"
            className="w-full h-full -rotate-90"
            aria-label="Channel distribution donut chart"
          >
            <circle
              cx="55"
              cy="55"
              r={radius}
              fill="none"
              stroke="#e2e8f0"
              strokeWidth="12"
            />
            {totalOrders > 0 && (
              <>
                <circle
                  cx="55"
                  cy="55"
                  r={radius}
                  fill="none"
                  stroke="#6366f1"
                  strokeWidth="12"
                  strokeDasharray={`${circumference} ${circumference}`}
                  strokeDashoffset="0"
                />
                <circle
                  cx="55"
                  cy="55"
                  r={radius}
                  fill="none"
                  stroke="#10b981"
                  strokeWidth="12"
                  strokeLinecap="round"
                  strokeDasharray={`${waStroke} ${circumference}`}
                  strokeDashoffset="0"
                />
              </>
            )}
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center">
            <span className="text-xl font-bold text-slate-900 tabular-nums">
              {waOrderPct}%
            </span>
            <span className="text-[10px] font-medium uppercase tracking-wide text-emerald-600">
              WhatsApp
            </span>
          </div>
        </div>

        <div className="space-y-3 flex-1 min-w-0">
          <div className="p-2.5 rounded-xl bg-emerald-50/70 border border-emerald-100">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-emerald-800 flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-emerald-500" />
                WhatsApp Bot
              </span>
              <span className="font-bold text-emerald-900 tabular-nums">
                {whatsappOrders}
              </span>
            </div>
            <div className="text-[11px] text-emerald-700/80 mt-0.5 tabular-nums">
              {formatMoney(whatsappRevenueCents)} revenue
            </div>
          </div>

          <div className="p-2.5 rounded-xl bg-indigo-50/70 border border-indigo-100">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-indigo-800 flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-indigo-500" />
                ERP Manual
              </span>
              <span className="font-bold text-indigo-900 tabular-nums">
                {manualOrders}
              </span>
            </div>
            <div className="text-[11px] text-indigo-700/80 mt-0.5 tabular-nums">
              {formatMoney(manualRevenueCents)} ({manualOrderPct}%)
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

const STATUS_META: Record<
  string,
  { label: string; bar: string; dot: string; badge: string }
> = {
  PENDING: {
    label: "Pending",
    bar: "bg-amber-400",
    dot: "bg-amber-400",
    badge: "text-amber-700 bg-amber-50",
  },
  CONFIRMED: {
    label: "Confirmed",
    bar: "bg-blue-500",
    dot: "bg-blue-500",
    badge: "text-blue-700 bg-blue-50",
  },
  PROCESSING: {
    label: "Processing",
    bar: "bg-indigo-500",
    dot: "bg-indigo-500",
    badge: "text-indigo-700 bg-indigo-50",
  },
  SHIPPED: {
    label: "Shipped",
    bar: "bg-purple-500",
    dot: "bg-purple-500",
    badge: "text-purple-700 bg-purple-50",
  },
  DELIVERED: {
    label: "Delivered",
    bar: "bg-emerald-500",
    dot: "bg-emerald-500",
    badge: "text-emerald-700 bg-emerald-50",
  },
  CANCELLED: {
    label: "Cancelled",
    bar: "bg-rose-400",
    dot: "bg-rose-400",
    badge: "text-rose-700 bg-rose-50",
  },
};

export function OrderPipelineCard({
  items,
  totalOrders,
}: {
  items: StatusBreakdownItem[];
  totalOrders: number;
}) {
  return (
    <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-5">
      <div className="flex items-center justify-between mb-3">
        <div>
          <h2 className="font-semibold text-slate-900 text-base">
            Order Fulfillment Pipeline
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Live distribution across {totalOrders} total orders
          </p>
        </div>
      </div>

      {/* Segmented bar */}
      <div className="h-3 w-full rounded-full bg-slate-100 overflow-hidden flex gap-0.5 mb-4">
        {totalOrders > 0 &&
          items
            .filter((i) => i.count > 0)
            .map((item) => {
              const pct = (item.count / totalOrders) * 100;
              const meta = STATUS_META[item.status] ?? {
                bar: "bg-slate-400",
              };
              return (
                <div
                  key={item.status}
                  style={{ width: `${pct}%` }}
                  title={`${item.status}: ${item.count} (${formatMoney(item.totalCents)})`}
                  className={`h-full ${meta.bar} transition-all duration-300`}
                />
              );
            })}
      </div>

      {/* Status grid */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
        {items.map((item) => {
          const meta = STATUS_META[item.status] ?? {
            label: item.status,
            dot: "bg-slate-400",
            badge: "text-slate-700 bg-slate-50",
          };
          return (
            <div
              key={item.status}
              className="rounded-xl border border-slate-100 bg-slate-50/60 px-3 py-2.5 hover:border-slate-200 transition-colors"
            >
              <div className="flex items-center gap-1.5 text-xs font-medium text-slate-600">
                <span className={`w-2 h-2 rounded-full ${meta.dot}`} />
                <span className="truncate">{meta.label}</span>
              </div>
              <div className="mt-1 flex items-baseline justify-between gap-1">
                <span className="text-lg font-bold text-slate-900 tabular-nums">
                  {item.count}
                </span>
                <span className="text-[11px] text-slate-500 tabular-nums truncate">
                  {formatMoney(item.totalCents)}
                </span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
