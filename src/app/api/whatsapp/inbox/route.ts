import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import {
  customers,
  whatsappMessages,
  whatsappSessions,
  type CartItem,
} from "@/db/schema";
import { asc, desc, eq } from "drizzle-orm";
import { normalizePhone } from "@/lib/format";
import { sendWhatsAppMessage } from "@/lib/whatsapp/cloud-api";
import { z } from "zod";

const inboxActionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("toggle_pause"),
    phone: z.string().min(3),
    botPaused: z.boolean(),
    reason: z.string().max(200).optional(),
  }),
  z.object({
    action: z.literal("send_agent_reply"),
    phone: z.string().min(3),
    text: z.string().min(1).max(2000),
    pauseBot: z.boolean().optional(),
  }),
]);

export async function GET(req: NextRequest) {
  try {
    const selectedRaw = req.nextUrl.searchParams.get("phone");
    const selectedPhone = selectedRaw ? normalizePhone(selectedRaw) : null;

    const [allSessions, allCustomers, recentMessages] = await Promise.all([
      db.select().from(whatsappSessions),
      db.select().from(customers),
      db
        .select()
        .from(whatsappMessages)
        .orderBy(desc(whatsappMessages.createdAt))
        .limit(500),
    ]);

    const customerByPhone = new Map(allCustomers.map((c) => [c.phone, c]));
    const sessionByPhone = new Map(allSessions.map((s) => [s.phone, s]));

    // Aggregate threads by phone
    const threadMap = new Map<
      string,
      {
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
    >();

    for (const s of allSessions) {
      const cust = customerByPhone.get(s.phone);
      const cart: CartItem[] = Array.isArray(s.cartJson) ? s.cartJson : [];
      const cartQty = cart.reduce((acc, item) => acc + item.qty, 0);
      threadMap.set(s.phone, {
        phone: s.phone,
        customerName: cust?.name ?? `WhatsApp ${s.phone.slice(-4)}`,
        customerId: cust?.id ?? s.customerId ?? null,
        botPaused: s.botPaused,
        pausedBy: s.pausedBy,
        handoverReason: s.handoverReason,
        state: s.state,
        cartItemCount: cartQty,
        lastMessageBody: "",
        lastMessageDirection: null,
        lastMessageAt: new Date(s.updatedAt).toISOString(),
        messageCount: 0,
      });
    }

    for (const msg of recentMessages) {
      let thread = threadMap.get(msg.phone);
      if (!thread) {
        const cust = customerByPhone.get(msg.phone);
        const sess = sessionByPhone.get(msg.phone);
        thread = {
          phone: msg.phone,
          customerName: cust?.name ?? `WhatsApp ${msg.phone.slice(-4)}`,
          customerId: cust?.id ?? null,
          botPaused: sess?.botPaused ?? false,
          pausedBy: sess?.pausedBy ?? "",
          handoverReason: sess?.handoverReason ?? "",
          state: sess?.state ?? "IDLE",
          cartItemCount: 0,
          lastMessageBody: msg.body,
          lastMessageDirection: msg.direction,
          lastMessageAt: new Date(msg.createdAt).toISOString(),
          messageCount: 0,
        };
        threadMap.set(msg.phone, thread);
      }

      thread.messageCount += 1;
      if (!thread.lastMessageBody) {
        thread.lastMessageBody = msg.body;
        thread.lastMessageDirection = msg.direction;
        thread.lastMessageAt = new Date(msg.createdAt).toISOString();
      }
    }

    const threads = Array.from(threadMap.values()).sort((a, b) => {
      // Prioritize paused/handover threads first, then most recent
      if (a.botPaused !== b.botPaused) return a.botPaused ? -1 : 1;
      return b.lastMessageAt.localeCompare(a.lastMessageAt);
    });

    const activePhone = selectedPhone || threads[0]?.phone || null;
    const messages = activePhone
      ? await db
          .select()
          .from(whatsappMessages)
          .where(eq(whatsappMessages.phone, activePhone))
          .orderBy(asc(whatsappMessages.createdAt))
      : [];

    return NextResponse.json({
      threads,
      activePhone,
      activeThread: threads.find((t) => t.phone === activePhone) ?? null,
      messages,
      pausedCount: threads.filter((t) => t.botPaused).length,
    });
  } catch (err) {
    console.error("GET /api/whatsapp/inbox error:", err);
    return NextResponse.json(
      { error: "Failed to load WhatsApp live inbox" },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = inboxActionSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid inbox action payload" },
        { status: 400 }
      );
    }

    const phone = normalizePhone(parsed.data.phone);
    if (!phone) {
      return NextResponse.json(
        { error: "Valid phone number required" },
        { status: 400 }
      );
    }

    // Ensure session exists
    let [session] = await db
      .select()
      .from(whatsappSessions)
      .where(eq(whatsappSessions.phone, phone));

    if (!session) {
      const [cust] = await db
        .select()
        .from(customers)
        .where(eq(customers.phone, phone));
      [session] = await db
        .insert(whatsappSessions)
        .values({
          phone,
          customerId: cust?.id ?? null,
          state: "IDLE",
          cartJson: [],
        })
        .returning();
    }

    if (parsed.data.action === "toggle_pause") {
      const { botPaused, reason } = parsed.data;
      const [updated] = await db
        .update(whatsappSessions)
        .set({
          botPaused,
          pausedBy: botPaused ? "Staff Agent" : "",
          handoverReason: botPaused ? reason || "Manual staff takeover" : "",
          updatedAt: new Date(),
        })
        .where(eq(whatsappSessions.id, session.id))
        .returning();

      return NextResponse.json({ session: updated });
    }

    // send_agent_reply
    const { text, pauseBot = true } = parsed.data;
    if (pauseBot && !session.botPaused) {
      await db
        .update(whatsappSessions)
        .set({
          botPaused: true,
          pausedBy: "Staff Agent",
          handoverReason: "Live agent replied",
          updatedAt: new Date(),
        })
        .where(eq(whatsappSessions.id, session.id));
    }

    const saved = await sendWhatsAppMessage({
      to: phone,
      text: text.trim(),
      senderRole: "AGENT",
      channel: "SIMULATOR",
      attemptCloudApi: true,
    });

    const messages = await db
      .select()
      .from(whatsappMessages)
      .where(eq(whatsappMessages.phone, phone))
      .orderBy(asc(whatsappMessages.createdAt));

    return NextResponse.json({ message: saved, messages });
  } catch (err) {
    console.error("POST /api/whatsapp/inbox error:", err);
    return NextResponse.json(
      { error: "Failed to process inbox action" },
      { status: 500 }
    );
  }
}
