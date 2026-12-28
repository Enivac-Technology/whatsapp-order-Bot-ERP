"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Plus, Search, MessageCircle, UserPlus } from "lucide-react";
import { formatMoney } from "@/lib/format";

interface CustomerRow {
  id: number;
  name: string;
  phone: string;
  email: string;
  address: string;
  notes: string;
  orderCount: number;
  totalSpentCents: number;
}

export default function CustomersPage() {
  const [customers, setCustomers] = useState<CustomerRow[]>([]);
  const [search, setSearch] = useState("");
  const [showModal, setShowModal] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState({
    name: "",
    phone: "",
    email: "",
    address: "",
    notes: "",
  });

  async function load() {
    const res = await fetch("/api/customers", { cache: "no-store" });
    const json = await res.json();
    if (res.ok) setCustomers(json.customers);
  }

  useEffect(() => {
    load();
  }, []);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const res = await fetch("/api/customers", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(form),
    });
    const json = await res.json();
    if (!res.ok) {
      setError(json.error || "Failed to add customer");
      return;
    }
    setShowModal(false);
    setForm({ name: "", phone: "", email: "", address: "", notes: "" });
    load();
  }

  const filtered = customers.filter(
    (c) =>
      c.name.toLowerCase().includes(search.toLowerCase()) ||
      c.phone.includes(search) ||
      c.email.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Customers</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Automatically populated from WhatsApp conversations or added manually.
          </p>
        </div>
        <button
          onClick={() => setShowModal(true)}
          className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-lg bg-slate-900 hover:bg-slate-800 text-white"
        >
          <Plus className="w-4 h-4" />
          Add Customer
        </button>
      </div>

      <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="p-4 border-b border-slate-200">
          <div className="relative max-w-sm">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Search name, phone, or email..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-slate-200"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-slate-500 text-xs uppercase">
              <tr>
                <th className="text-left px-5 py-3 font-medium">Customer</th>
                <th className="text-left px-5 py-3 font-medium">WhatsApp Phone</th>
                <th className="text-left px-5 py-3 font-medium">Address</th>
                <th className="text-right px-5 py-3 font-medium">Orders</th>
                <th className="text-right px-5 py-3 font-medium">Lifetime Spend</th>
                <th className="text-right px-5 py-3 font-medium">Chat</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((c) => (
                <tr key={c.id} className="hover:bg-slate-50/70">
                  <td className="px-5 py-3.5">
                    <div className="font-medium text-slate-900">{c.name}</div>
                    {c.email && (
                      <div className="text-xs text-slate-400">{c.email}</div>
                    )}
                  </td>
                  <td className="px-5 py-3.5 font-mono text-xs text-slate-700">
                    {c.phone}
                  </td>
                  <td className="px-5 py-3.5 text-slate-600 max-w-xs truncate">
                    {c.address || "—"}
                  </td>
                  <td className="px-5 py-3.5 text-right tabular-nums">
                    {c.orderCount}
                  </td>
                  <td className="px-5 py-3.5 text-right font-semibold tabular-nums">
                    {formatMoney(c.totalSpentCents)}
                  </td>
                  <td className="px-5 py-3.5 text-right">
                    <Link
                      href={`/whatsapp?phone=${encodeURIComponent(c.phone)}`}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                    >
                      <MessageCircle className="w-3.5 h-3.5" />
                      Simulate
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {showModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-md border border-slate-200 overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <div className="flex items-center gap-2 font-semibold">
                <UserPlus className="w-4 h-4 text-emerald-600" />
                Add Customer
              </div>
              <button
                onClick={() => setShowModal(false)}
                className="text-xs text-slate-400"
              >
                Close
              </button>
            </div>
            <form onSubmit={handleCreate} className="p-6 space-y-3.5">
              {error && (
                <div className="p-3 rounded-lg bg-rose-50 text-rose-700 text-xs">
                  {error}
                </div>
              )}
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Full Name *
                </label>
                <input
                  required
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  WhatsApp Phone (E.164) *
                </label>
                <input
                  required
                  placeholder="+94771234567"
                  value={form.phone}
                  onChange={(e) => setForm({ ...form, phone: e.target.value })}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Email
                </label>
                <input
                  type="email"
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Delivery Address
                </label>
                <input
                  value={form.address}
                  onChange={(e) => setForm({ ...form, address: e.target.value })}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200"
                />
              </div>
              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="px-4 py-2 text-sm rounded-lg border border-slate-200 text-slate-600"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-sm font-medium rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white"
                >
                  Save Customer
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
