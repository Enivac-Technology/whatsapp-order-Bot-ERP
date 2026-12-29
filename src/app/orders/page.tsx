"use client";

import { useEffect, useState } from "react";
import { Plus, RefreshCw, ChevronRight, X, Truck, ExternalLink, CheckCircle2 } from "lucide-react";
import { formatDateTime, formatMoney } from "@/lib/format";
import {
  InvoiceStatusBadge,
  OrderStatusBadge,
  SourceBadge,
} from "@/components/StatusBadge";

interface OrderItemRow {
  id: number;
  skuSnapshot: string;
  productNameSnapshot: string;
  quantity: number;
  unitPriceCents: number;
  lineTotalCents: number;
}

interface OrderRow {
  id: number;
  orderNumber: string;
  status: string;
  source: string;
  subtotalCents: number;
  taxCents: number;
  totalCents: number;
  shippingAddress: string;
  trackingNumber?: string;
  trackingUrl?: string;
  notes: string;
  createdAt: string;
  customer: { id: number; name: string; phone: string; address: string } | null;
  items: OrderItemRow[];
  invoice: { id: number; invoiceNumber: string; status: string } | null;
}

interface CustomerOption {
  id: number;
  name: string;
  phone: string;
  address: string;
}

interface ProductOption {
  id: number;
  sku: string;
  name: string;
  priceCents: number;
  stockQty: number;
  active: boolean;
}

const STATUSES = [
  "ALL",
  "PENDING",
  "CONFIRMED",
  "PROCESSING",
  "SHIPPED",
  "DELIVERED",
  "CANCELLED",
];

const NEXT_STATUS_ACTIONS: Record<
  string,
  Array<{ label: string; status: string; danger?: boolean }>
> = {
  PENDING: [
    { label: "Confirm Order", status: "CONFIRMED" },
    { label: "Cancel & Restock", status: "CANCELLED", danger: true },
  ],
  CONFIRMED: [
    { label: "Start Processing", status: "PROCESSING" },
    { label: "Mark Shipped", status: "SHIPPED" },
    { label: "Cancel & Restock", status: "CANCELLED", danger: true },
  ],
  PROCESSING: [
    { label: "Mark Shipped", status: "SHIPPED" },
    { label: "Cancel & Restock", status: "CANCELLED", danger: true },
  ],
  SHIPPED: [{ label: "Mark Delivered", status: "DELIVERED" }],
  DELIVERED: [],
  CANCELLED: [],
};

export default function OrdersPage() {
  const [orders, setOrders] = useState<OrderRow[]>([]);
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [selected, setSelected] = useState<OrderRow | null>(null);
  const [updating, setUpdating] = useState(false);
  const [trackingNumber, setTrackingNumber] = useState("");
  const [trackingUrl, setTrackingUrl] = useState("");
  const [notifyToast, setNotifyToast] = useState<string | null>(null);

  // Manual order modal state
  const [showCreate, setShowCreate] = useState(false);
  const [customers, setCustomers] = useState<CustomerOption[]>([]);
  const [products, setProducts] = useState<ProductOption[]>([]);
  const [customerId, setCustomerId] = useState("");
  const [shippingAddress, setShippingAddress] = useState("");
  const [notes, setNotes] = useState("");
  const [lineItems, setLineItems] = useState<
    Array<{ productId: string; quantity: number }>
  >([{ productId: "", quantity: 1 }]);
  const [createError, setCreateError] = useState<string | null>(null);

  async function loadOrders() {
    const res = await fetch("/api/orders", { cache: "no-store" });
    const json = await res.json();
    if (res.ok) {
      setOrders(json.orders);
      if (selected) {
        const refreshed = json.orders.find((o: OrderRow) => o.id === selected.id);
        if (refreshed) setSelected(refreshed);
      }
    }
  }

  async function openCreateModal() {
    setShowCreate(true);
    setCreateError(null);
    const [cRes, pRes] = await Promise.all([
      fetch("/api/customers"),
      fetch("/api/products"),
    ]);
    const cJson = await cRes.json();
    const pJson = await pRes.json();
    if (cRes.ok) {
      setCustomers(cJson.customers);
      if (cJson.customers[0]) {
        setCustomerId(String(cJson.customers[0].id));
        setShippingAddress(cJson.customers[0].address || "");
      }
    }
    if (pRes.ok) {
      const active = pJson.products.filter(
        (p: ProductOption) => p.active && p.stockQty > 0
      );
      setProducts(active);
      if (active[0]) {
        setLineItems([{ productId: String(active[0].id), quantity: 1 }]);
      }
    }
  }

  useEffect(() => {
    loadOrders();
  }, []);

  async function updateStatus(orderId: number, status: string) {
    setUpdating(true);
    setNotifyToast(null);
    try {
      const res = await fetch(`/api/orders/${orderId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          status,
          ...(trackingNumber.trim() ? { trackingNumber: trackingNumber.trim() } : {}),
          ...(trackingUrl.trim() ? { trackingUrl: trackingUrl.trim() } : {}),
          notifyCustomer: true,
        }),
      });
      if (res.ok) {
        setNotifyToast(
          `Order updated to ${status} & WhatsApp notification sent to customer.`
        );
        await loadOrders();
      }
    } finally {
      setUpdating(false);
    }
  }

  async function handleCreateOrder(e: React.FormEvent) {
    e.preventDefault();
    setCreateError(null);
    try {
      const validItems = lineItems
        .filter((l) => l.productId && l.quantity > 0)
        .map((l) => ({
          productId: parseInt(l.productId, 10),
          quantity: l.quantity,
        }));
      const res = await fetch("/api/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          customerId: parseInt(customerId, 10),
          shippingAddress,
          notes,
          items: validItems,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to create order");
      setShowCreate(false);
      setNotes("");
      loadOrders();
    } catch (err) {
      setCreateError(err instanceof Error ? err.message : "Failed to create order");
    }
  }

  const filtered =
    statusFilter === "ALL"
      ? orders
      : orders.filter((o) => o.status === statusFilter);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Orders</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Manage WhatsApp and manual orders. Status updates notify customers on WhatsApp automatically.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={loadOrders}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-sm rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700"
          >
            <RefreshCw className="w-4 h-4" />
            Refresh
          </button>
          <button
            onClick={openCreateModal}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-lg bg-slate-900 hover:bg-slate-800 text-white"
          >
            <Plus className="w-4 h-4" />
            New Manual Order
          </button>
        </div>
      </div>

      <div className="flex flex-wrap gap-1.5">
        {STATUSES.map((st) => (
          <button
            key={st}
            onClick={() => setStatusFilter(st)}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
              statusFilter === st
                ? "bg-slate-900 text-white"
                : "bg-white border border-slate-200 text-slate-600 hover:bg-slate-50"
            }`}
          >
            {st}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
        <div className="lg:col-span-2 bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-slate-500 text-xs uppercase">
                <tr>
                  <th className="text-left px-5 py-3 font-medium">Order</th>
                  <th className="text-left px-5 py-3 font-medium">Customer</th>
                  <th className="text-left px-5 py-3 font-medium">Source</th>
                  <th className="text-left px-5 py-3 font-medium">Status</th>
                  <th className="text-right px-5 py-3 font-medium">Total</th>
                  <th className="w-8" />
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.length === 0 ? (
                  <tr>
                    <td
                      colSpan={6}
                      className="px-5 py-10 text-center text-slate-400"
                    >
                      No orders matching this filter.
                    </td>
                  </tr>
                ) : (
                  filtered.map((o) => (
                    <tr
                      key={o.id}
                      onClick={() => {
                        setSelected(o);
                        setTrackingNumber(o.trackingNumber || "");
                        setTrackingUrl(o.trackingUrl || "");
                        setNotifyToast(null);
                      }}
                      className={`cursor-pointer transition-colors ${
                        selected?.id === o.id
                          ? "bg-emerald-50/60"
                          : "hover:bg-slate-50"
                      }`}
                    >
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
                          {o.customer?.name ?? "Unknown"}
                        </div>
                        <div className="text-xs text-slate-400">
                          {o.customer?.phone}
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
                      <td className="pr-4 text-slate-400">
                        <ChevronRight className="w-4 h-4" />
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 shadow-xs p-5">
          {!selected ? (
            <div className="py-12 text-center text-sm text-slate-400">
              Select an order to inspect items, invoice status, and advance fulfillment.
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="text-lg font-bold text-slate-900">
                    {selected.orderNumber}
                  </div>
                  <div className="text-xs text-slate-400">
                    {formatDateTime(selected.createdAt)}
                  </div>
                </div>
                <OrderStatusBadge status={selected.status} />
              </div>

              <div className="p-3 rounded-lg bg-slate-50 border border-slate-100 text-xs space-y-1">
                <div className="font-semibold text-slate-700">
                  {selected.customer?.name}
                </div>
                <div className="text-slate-500">{selected.customer?.phone}</div>
                <div className="text-slate-500">
                  📍 {selected.shippingAddress || "No address provided"}
                </div>
              </div>

              <div>
                <div className="text-xs font-semibold uppercase text-slate-500 mb-2">
                  Line Items
                </div>
                <div className="divide-y divide-slate-100 border border-slate-100 rounded-lg">
                  {selected.items.map((item) => (
                    <div
                      key={item.id}
                      className="px-3 py-2 flex items-center justify-between text-xs"
                    >
                      <div>
                        <div className="font-medium text-slate-800">
                          {item.productNameSnapshot}
                        </div>
                        <div className="text-slate-400">
                          {item.skuSnapshot} × {item.quantity} @{" "}
                          {formatMoney(item.unitPriceCents)}
                        </div>
                      </div>
                      <div className="font-semibold tabular-nums">
                        {formatMoney(item.lineTotalCents)}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="text-xs space-y-1 pt-1 border-t border-slate-100">
                <div className="flex justify-between text-slate-500">
                  <span>Subtotal</span>
                  <span>{formatMoney(selected.subtotalCents)}</span>
                </div>
                <div className="flex justify-between text-slate-500">
                  <span>Tax</span>
                  <span>{formatMoney(selected.taxCents)}</span>
                </div>
                <div className="flex justify-between font-bold text-sm text-slate-900 pt-1">
                  <span>Total</span>
                  <span>{formatMoney(selected.totalCents)}</span>
                </div>
              </div>

              {selected.invoice && (
                <div className="flex items-center justify-between p-3 rounded-lg bg-slate-50 border border-slate-100 text-xs">
                  <div>
                    <div className="text-slate-400">Invoice</div>
                    <div className="font-semibold text-slate-800">
                      {selected.invoice.invoiceNumber}
                    </div>
                  </div>
                  <InvoiceStatusBadge status={selected.invoice.status} />
                </div>
              )}

              {(selected.trackingNumber || selected.trackingUrl) && (
                <div className="p-3 rounded-lg bg-indigo-50/70 border border-indigo-100 text-xs space-y-1">
                  <div className="font-semibold text-indigo-900 flex items-center gap-1.5">
                    <Truck className="w-3.5 h-3.5" />
                    Shipment Tracking
                  </div>
                  {selected.trackingNumber && (
                    <div className="text-indigo-800 font-mono">
                      #{selected.trackingNumber}
                    </div>
                  )}
                  {selected.trackingUrl && (
                    <a
                      href={selected.trackingUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-indigo-700 hover:underline font-medium break-all"
                    >
                      {selected.trackingUrl}
                      <ExternalLink className="w-3 h-3 shrink-0" />
                    </a>
                  )}
                </div>
              )}

              {notifyToast && (
                <div className="p-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />
                  <span>{notifyToast}</span>
                </div>
              )}

              {(NEXT_STATUS_ACTIONS[selected.status]?.length ?? 0) > 0 && (
                <div className="pt-2 space-y-2.5">
                  <div className="text-xs font-semibold uppercase text-slate-500">
                    Fulfillment Actions (Auto-notifies WhatsApp)
                  </div>
                  {["CONFIRMED", "PROCESSING", "SHIPPED"].includes(
                    selected.status
                  ) && (
                    <div className="space-y-2 p-3 rounded-lg bg-slate-50 border border-slate-100">
                      <div className="text-[11px] font-medium text-slate-600">
                        Optional Tracking Info (included in WhatsApp message)
                      </div>
                      <input
                        value={trackingNumber}
                        onChange={(e) => setTrackingNumber(e.target.value)}
                        placeholder="Tracking # (e.g. DHL-882910)"
                        className="w-full px-2.5 py-1.5 text-xs rounded-md border border-slate-200 bg-white"
                      />
                      <input
                        value={trackingUrl}
                        onChange={(e) => setTrackingUrl(e.target.value)}
                        placeholder="Tracking URL (e.g. https://track.example.com/882910)"
                        className="w-full px-2.5 py-1.5 text-xs rounded-md border border-slate-200 bg-white"
                      />
                    </div>
                  )}
                  <div className="flex flex-col gap-2">
                    {NEXT_STATUS_ACTIONS[selected.status].map((act) => (
                      <button
                        key={act.status}
                        disabled={updating}
                        onClick={() => updateStatus(selected.id, act.status)}
                        className={`w-full py-2 px-3 rounded-lg text-xs font-semibold transition-colors disabled:opacity-50 cursor-pointer ${
                          act.danger
                            ? "border border-rose-200 text-rose-700 hover:bg-rose-50"
                            : "bg-emerald-600 hover:bg-emerald-700 text-white"
                        }`}
                      >
                        {act.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {showCreate && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-lg border border-slate-200 overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <div className="font-semibold text-slate-900">
                Create Manual ERP Order
              </div>
              <button onClick={() => setShowCreate(false)}>
                <X className="w-4 h-4 text-slate-400" />
              </button>
            </div>
            <form onSubmit={handleCreateOrder} className="p-6 space-y-4">
              {createError && (
                <div className="p-3 rounded-lg bg-rose-50 text-rose-700 text-xs">
                  {createError}
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Customer *
                </label>
                <select
                  required
                  value={customerId}
                  onChange={(e) => {
                    setCustomerId(e.target.value);
                    const c = customers.find(
                      (x) => String(x.id) === e.target.value
                    );
                    if (c) setShippingAddress(c.address || "");
                  }}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 bg-white"
                >
                  {customers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.phone})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-medium text-slate-600">
                    Items *
                  </label>
                  <button
                    type="button"
                    onClick={() =>
                      setLineItems([
                        ...lineItems,
                        { productId: String(products[0]?.id || ""), quantity: 1 },
                      ])
                    }
                    className="text-xs font-medium text-emerald-700 hover:underline"
                  >
                    + Add Line
                  </button>
                </div>
                <div className="space-y-2">
                  {lineItems.map((line, idx) => (
                    <div key={idx} className="flex gap-2">
                      <select
                        value={line.productId}
                        onChange={(e) => {
                          const next = [...lineItems];
                          next[idx].productId = e.target.value;
                          setLineItems(next);
                        }}
                        className="flex-1 px-3 py-2 text-sm rounded-lg border border-slate-200 bg-white"
                      >
                        {products.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.sku} — {p.name} ({formatMoney(p.priceCents)},{" "}
                            {p.stockQty} left)
                          </option>
                        ))}
                      </select>
                      <input
                        type="number"
                        min={1}
                        value={line.quantity}
                        onChange={(e) => {
                          const next = [...lineItems];
                          next[idx].quantity = Math.max(
                            1,
                            parseInt(e.target.value || "1", 10)
                          );
                          setLineItems(next);
                        }}
                        className="w-20 px-3 py-2 text-sm rounded-lg border border-slate-200"
                      />
                    </div>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Shipping Address
                </label>
                <input
                  value={shippingAddress}
                  onChange={(e) => setShippingAddress(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Notes
                </label>
                <input
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Optional internal note"
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200"
                />
              </div>

              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowCreate(false)}
                  className="px-4 py-2 text-sm rounded-lg border border-slate-200 text-slate-600"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-sm font-medium rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white"
                >
                  Create Order & Invoice
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
