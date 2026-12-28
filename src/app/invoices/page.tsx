"use client";

import { useEffect, useState } from "react";
import { CheckCircle2, Printer, X } from "lucide-react";
import { BUSINESS_NAME, formatDate, formatMoney } from "@/lib/format";
import { InvoiceStatusBadge } from "@/components/StatusBadge";

interface InvoiceRow {
  id: number;
  invoiceNumber: string;
  status: string;
  subtotalCents: number;
  taxCents: number;
  totalCents: number;
  dueDate: string;
  paidAt: string | null;
  createdAt: string;
  order: {
    orderNumber: string;
    shippingAddress: string;
    source: string;
  } | null;
  customer: {
    name: string;
    phone: string;
    email: string;
    address: string;
  } | null;
  items: Array<{
    id: number;
    skuSnapshot: string;
    productNameSnapshot: string;
    quantity: number;
    unitPriceCents: number;
    lineTotalCents: number;
  }>;
}

export default function InvoicesPage() {
  const [invoices, setInvoices] = useState<InvoiceRow[]>([]);
  const [filter, setFilter] = useState("ALL");
  const [preview, setPreview] = useState<InvoiceRow | null>(null);

  async function load() {
    const res = await fetch("/api/invoices", { cache: "no-store" });
    const json = await res.json();
    if (res.ok) setInvoices(json.invoices);
  }

  useEffect(() => {
    load();
  }, []);

  async function markStatus(id: number, status: "PAID" | "VOID") {
    await fetch(`/api/invoices/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status }),
    });
    await load();
    if (preview?.id === id) {
      setPreview(null);
    }
  }

  const filtered =
    filter === "ALL" ? invoices : invoices.filter((i) => i.status === filter);

  return (
    <div className="space-y-6">
      <div className="no-print flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Invoices</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Automatically generated for every WhatsApp and manual order. Marking PAID notifies the customer on WhatsApp.
          </p>
        </div>
        <div className="flex gap-1.5">
          {["ALL", "UNPAID", "PAID", "VOID"].map((st) => (
            <button
              key={st}
              onClick={() => setFilter(st)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium ${
                filter === st
                  ? "bg-slate-900 text-white"
                  : "bg-white border border-slate-200 text-slate-600 hover:bg-slate-50"
              }`}
            >
              {st}
            </button>
          ))}
        </div>
      </div>

      <div className="no-print bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-slate-500 text-xs uppercase">
              <tr>
                <th className="text-left px-5 py-3 font-medium">Invoice #</th>
                <th className="text-left px-5 py-3 font-medium">Order #</th>
                <th className="text-left px-5 py-3 font-medium">Customer</th>
                <th className="text-left px-5 py-3 font-medium">Due Date</th>
                <th className="text-left px-5 py-3 font-medium">Status</th>
                <th className="text-right px-5 py-3 font-medium">Amount</th>
                <th className="text-right px-5 py-3 font-medium">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((inv) => (
                <tr key={inv.id} className="hover:bg-slate-50/70">
                  <td className="px-5 py-3.5 font-semibold text-slate-900">
                    {inv.invoiceNumber}
                  </td>
                  <td className="px-5 py-3.5 text-slate-600">
                    {inv.order?.orderNumber ?? "—"}
                  </td>
                  <td className="px-5 py-3.5">
                    <div className="font-medium text-slate-800">
                      {inv.customer?.name ?? "Unknown"}
                    </div>
                    <div className="text-xs text-slate-400">
                      {inv.customer?.phone}
                    </div>
                  </td>
                  <td className="px-5 py-3.5 text-slate-600">
                    {formatDate(inv.dueDate)}
                  </td>
                  <td className="px-5 py-3.5">
                    <InvoiceStatusBadge status={inv.status} />
                  </td>
                  <td className="px-5 py-3.5 text-right font-semibold tabular-nums">
                    {formatMoney(inv.totalCents)}
                  </td>
                  <td className="px-5 py-3.5 text-right">
                    <div className="inline-flex items-center gap-2">
                      {inv.status === "UNPAID" && (
                        <button
                          onClick={() => markStatus(inv.id, "PAID")}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium bg-emerald-600 hover:bg-emerald-700 text-white"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Mark Paid
                        </button>
                      )}
                      <button
                        onClick={() => setPreview(inv)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium border border-slate-200 hover:bg-slate-50 text-slate-700"
                      >
                        <Printer className="w-3.5 h-3.5" />
                        View
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {preview && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-2xl border border-slate-200 overflow-hidden">
            <div className="no-print px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <div className="font-semibold">
                Invoice {preview.invoiceNumber}
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-slate-900 text-white"
                >
                  <Printer className="w-3.5 h-3.5" />
                  Print / Save PDF
                </button>
                <button
                  onClick={() => setPreview(null)}
                  className="p-1 text-slate-400 hover:text-slate-600"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="p-8 space-y-6">
              <div className="flex justify-between items-start">
                <div>
                  <div className="text-xl font-bold text-slate-900">
                    {BUSINESS_NAME}
                  </div>
                  <div className="text-xs text-slate-500 mt-1">
                    Order-to-Cash ERP Invoice
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-lg font-bold text-slate-900">
                    {preview.invoiceNumber}
                  </div>
                  <div className="text-xs text-slate-500">
                    Issued: {formatDate(preview.createdAt)}
                  </div>
                  <div className="text-xs text-slate-500">
                    Due: {formatDate(preview.dueDate)}
                  </div>
                  <div className="mt-1">
                    <InvoiceStatusBadge status={preview.status} />
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4 p-4 rounded-xl bg-slate-50 text-xs">
                <div>
                  <div className="font-semibold text-slate-500 uppercase mb-1">
                    Billed To
                  </div>
                  <div className="font-semibold text-slate-900 text-sm">
                    {preview.customer?.name}
                  </div>
                  <div className="text-slate-600">{preview.customer?.phone}</div>
                  <div className="text-slate-600">
                    {preview.order?.shippingAddress || preview.customer?.address}
                  </div>
                </div>
                <div className="text-right">
                  <div className="font-semibold text-slate-500 uppercase mb-1">
                    Reference
                  </div>
                  <div className="text-slate-800">
                    Order: {preview.order?.orderNumber}
                  </div>
                  {preview.paidAt && (
                    <div className="text-emerald-700 font-medium mt-1">
                      Paid on {formatDate(preview.paidAt)}
                    </div>
                  )}
                </div>
              </div>

              <table className="w-full text-sm">
                <thead className="border-b border-slate-200 text-xs text-slate-500 uppercase">
                  <tr>
                    <th className="text-left py-2">Item</th>
                    <th className="text-right py-2">Qty</th>
                    <th className="text-right py-2">Unit Price</th>
                    <th className="text-right py-2">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {preview.items.map((item) => (
                    <tr key={item.id}>
                      <td className="py-2.5">
                        <div className="font-medium text-slate-900">
                          {item.productNameSnapshot}
                        </div>
                        <div className="text-xs text-slate-400">
                          {item.skuSnapshot}
                        </div>
                      </td>
                      <td className="py-2.5 text-right">{item.quantity}</td>
                      <td className="py-2.5 text-right tabular-nums">
                        {formatMoney(item.unitPriceCents)}
                      </td>
                      <td className="py-2.5 text-right font-medium tabular-nums">
                        {formatMoney(item.lineTotalCents)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>

              <div className="flex justify-end">
                <div className="w-60 space-y-1.5 text-sm">
                  <div className="flex justify-between text-slate-500">
                    <span>Subtotal</span>
                    <span className="tabular-nums">
                      {formatMoney(preview.subtotalCents)}
                    </span>
                  </div>
                  <div className="flex justify-between text-slate-500">
                    <span>Tax</span>
                    <span className="tabular-nums">
                      {formatMoney(preview.taxCents)}
                    </span>
                  </div>
                  <div className="flex justify-between font-bold text-base text-slate-900 pt-2 border-t border-slate-200">
                    <span>Total Due</span>
                    <span className="tabular-nums">
                      {formatMoney(preview.totalCents)}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
