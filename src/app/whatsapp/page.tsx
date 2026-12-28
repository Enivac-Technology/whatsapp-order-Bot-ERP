"use client";

import { Suspense, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  Send,
  MessageCircle,
  CheckCircle2,
  PlugZap,
  RefreshCw,
} from "lucide-react";
import { formatDateTime } from "@/lib/format";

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
  } | null;
  channel: string;
  createdAt: string;
}

interface CustomerItem {
  id: number;
  name: string;
  phone: string;
}

function WhatsAppSimulatorInner() {
  const searchParams = useSearchParams();
  const initialPhone = searchParams.get("phone") || "+94771234567";

  const [phone, setPhone] = useState(initialPhone);
  const [customPhone, setCustomPhone] = useState(initialPhone);
  const [messages, setMessages] = useState<MessageRow[]>([]);
  const [customers, setCustomers] = useState<CustomerItem[]>([]);
  const [cloudApiConfigured, setCloudApiConfigured] = useState(false);
  const [verifyToken, setVerifyToken] = useState("");
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  async function loadThread(targetPhone: string) {
    setError(null);
    try {
      const res = await fetch(
        `/api/whatsapp/simulate?phone=${encodeURIComponent(targetPhone)}`,
        { cache: "no-store" }
      );
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to load chat");
      setMessages(json.messages);
      setCustomers(json.customers || []);
      setCloudApiConfigured(Boolean(json.cloudApiConfigured));
      setVerifyToken(json.verifyToken || "");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load simulator");
    }
  }

  useEffect(() => {
    loadThread(phone);
  }, [phone]);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages]);

  async function sendMessage(text: string, buttonId?: string) {
    if (!text.trim() && !buttonId) return;
    setSending(true);
    setError(null);
    try {
      const res = await fetch("/api/whatsapp/simulate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          phone,
          text,
          buttonId,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to send message");
      setMessages(json.messages);
      setInput("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to send");
    } finally {
      setSending(false);
    }
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    sendMessage(input);
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">
            WhatsApp Order Bot & Simulator
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Test the full live order flow locally—uses the exact same bot engine and database as the Meta Cloud API webhook.
          </p>
        </div>
        <button
          onClick={() => loadThread(phone)}
          className="inline-flex items-center gap-1.5 px-3 py-2 text-sm rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700"
        >
          <RefreshCw className="w-4 h-4" />
          Sync Messages
        </button>
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-sm">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Interactive WhatsApp Phone Simulator */}
        <div className="lg:col-span-7 bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden flex flex-col h-[680px]">
          <div className="bg-emerald-700 text-white px-4 py-3 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-full bg-emerald-500 flex items-center justify-center">
                <MessageCircle className="w-5 h-5" />
              </div>
              <div>
                <div className="font-semibold text-sm">Apex Trade Order Bot</div>
                <div className="text-[11px] text-emerald-100">
                  Simulating as {phone}
                </div>
              </div>
            </div>
            <div className="flex items-center gap-1.5">
              <select
                value={phone}
                onChange={(e) => {
                  setPhone(e.target.value);
                  setCustomPhone(e.target.value);
                }}
                className="text-xs bg-emerald-800 text-white border border-emerald-600 rounded-lg px-2 py-1.5 focus:outline-none"
              >
                {customers.map((c) => (
                  <option key={c.id} value={c.phone}>
                    {c.name} ({c.phone})
                  </option>
                ))}
                {!customers.some((c) => c.phone === phone) && (
                  <option value={phone}>Custom ({phone})</option>
                )}
              </select>
            </div>
          </div>

          <div
            ref={scrollRef}
            className="flex-1 overflow-y-auto p-4 space-y-3 bg-[#efeae2]"
          >
            {messages.length === 0 && (
              <div className="text-center my-10">
                <div className="inline-block bg-white/90 text-slate-600 text-xs px-4 py-2 rounded-full shadow-xs">
                  Send <strong>hi</strong> or <strong>catalog</strong> to start ordering!
                </div>
              </div>
            )}

            {messages.map((m) => {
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
                    {m.body}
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
                            disabled={sending}
                            onClick={() => sendMessage(btn.title, btn.id)}
                            className="px-3 py-1.5 rounded-xl bg-white hover:bg-emerald-50 text-emerald-700 border border-emerald-200 text-xs font-semibold shadow-xs transition-colors"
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
            {["hi", "catalog", "add COF-001 2", "cart", "checkout", "orders"].map(
              (cmd) => (
                <button
                  key={cmd}
                  type="button"
                  disabled={sending}
                  onClick={() => sendMessage(cmd)}
                  className="px-2.5 py-1 rounded-full bg-white border border-slate-200 hover:border-emerald-400 text-[11px] font-mono text-slate-700"
                >
                  {cmd}
                </button>
              )
            )}
          </div>

          <form
            onSubmit={handleSubmit}
            className="p-3 bg-white border-t border-slate-200 flex items-center gap-2"
          >
            <input
              type="text"
              placeholder="Type a WhatsApp message (e.g. 'catalog' or 'add COF-001 2')..."
              value={input}
              onChange={(e) => setInput(e.target.value)}
              className="flex-1 px-4 py-2.5 text-sm rounded-full border border-slate-200 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500"
            />
            <button
              type="submit"
              disabled={sending || !input.trim()}
              className="w-10 h-10 rounded-full bg-emerald-600 hover:bg-emerald-700 text-white flex items-center justify-center disabled:opacity-50"
            >
              <Send className="w-4 h-4" />
            </button>
          </form>
        </div>

        {/* Right Column: Customer Phone Switcher + Meta Cloud API Setup */}
        <div className="lg:col-span-5 space-y-5">
          <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-3">
            <h2 className="font-semibold text-sm text-slate-900">
              Test as a New Phone Number
            </h2>
            <p className="text-xs text-slate-500">
              Enter any phone number to simulate a brand-new WhatsApp buyer. The bot will auto-register them in ERP Customers.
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
                onClick={() => setPhone(customPhone)}
                className="px-3.5 py-2 text-xs font-semibold rounded-lg bg-slate-900 text-white hover:bg-slate-800"
              >
                Switch
              </button>
            </div>
          </div>

          <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 font-semibold text-sm text-slate-900">
                <PlugZap className="w-4 h-4 text-emerald-600" />
                Meta WhatsApp Cloud API
              </div>
              {cloudApiConfigured ? (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium bg-emerald-50 text-emerald-700 border border-emerald-200">
                  <CheckCircle2 className="w-3.5 h-3.5" /> Connected
                </span>
              ) : (
                <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-amber-50 text-amber-700 border border-amber-200">
                  Simulator Mode
                </span>
              )}
            </div>

            <div className="text-xs text-slate-600 space-y-2.5">
              <p>
                To connect a real WhatsApp Business number via Meta Cloud API:
              </p>
              <ol className="list-decimal list-inside space-y-1.5 text-slate-600">
                <li>
                  Create a Meta App with the <strong>WhatsApp</strong> product at{" "}
                  <span className="font-mono text-slate-800">
                    developers.facebook.com
                  </span>
                </li>
                <li>
                  Add <code className="bg-slate-100 px-1 rounded">WHATSAPP_ACCESS_TOKEN</code>{" "}
                  and <code className="bg-slate-100 px-1 rounded">WHATSAPP_PHONE_NUMBER_ID</code>{" "}
                  to your <code className="bg-slate-100 px-1 rounded">.env</code>
                </li>
                <li>
                  Expose your server (e.g. Vercel or <code className="bg-slate-100 px-1 rounded">ngrok http 3000</code>) and set Webhook Callback URL:
                  <div className="mt-1 p-2 rounded bg-slate-900 text-emerald-300 font-mono text-[11px] break-all">
                    https://&lt;your-domain&gt;/api/whatsapp/webhook
                  </div>
                </li>
                <li>
                  Use Verify Token:
                  <div className="mt-1 p-2 rounded bg-slate-100 text-slate-800 font-mono text-[11px]">
                    {verifyToken || "whatsapp_erp_verify_token_123"}
                  </div>
                </li>
                <li>
                  Subscribe to the <strong>messages</strong> webhook field.
                </li>
              </ol>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function WhatsAppPage() {
  return (
    <Suspense
      fallback={
        <div className="p-8 text-sm text-slate-500">
          Loading WhatsApp Simulator...
        </div>
      }
    >
      <WhatsAppSimulatorInner />
    </Suspense>
  );
}
