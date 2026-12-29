import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import {
  customers,
  products,
  whatsappSessions,
  type CartItem,
} from "@/db/schema";
import { eq } from "drizzle-orm";
import { BUSINESS_NAME, formatMoney, normalizePhone } from "@/lib/format";
import { sendWhatsAppMessage } from "@/lib/whatsapp/cloud-api";
import { z } from "zod";

const reminderSchema = z.object({
  phone: z.string().min(3).optional(),
  phones: z.array(z.string().min(3)).optional(),
  customMessage: z.string().max(1000).optional(),
});

export async function GET(req: NextRequest) {
  try {
    const thresholdParam = Number(
      req.nextUrl.searchParams.get("thresholdMinutes") ?? "120"
    );
    const thresholdMinutes =
      Number.isFinite(thresholdParam) && thresholdParam >= 0
        ? thresholdParam
        : 120;

    const [allSessions, allProducts, allCustomers] = await Promise.all([
      db.select().from(whatsappSessions),
      db.select().from(products),
      db.select().from(customers),
    ]);

    const productById = new Map(allProducts.map((p) => [p.id, p]));
    const customerByPhone = new Map(allCustomers.map((c) => [c.phone, c]));
    const nowMs = Date.now();

    const carts = allSessions
      .filter((s) => Array.isArray(s.cartJson) && s.cartJson.length > 0)
      .map((s) => {
        const cart: CartItem[] = Array.isArray(s.cartJson) ? s.cartJson : [];
        const items = cart
          .map((ci) => {
            const p = productById.get(ci.productId);
            if (!p) return null;
            return {
              productId: p.id,
              sku: p.sku,
              name: p.name,
              qty: ci.qty,
              unitPriceCents: p.priceCents,
              lineTotalCents: p.priceCents * ci.qty,
            };
          })
          .filter((x): x is NonNullable<typeof x> => x !== null);

        const totalCents = items.reduce((acc, i) => acc + i.lineTotalCents, 0);
        const itemCount = items.reduce((acc, i) => acc + i.qty, 0);
        const idleMinutes = Math.max(
          0,
          Math.floor((nowMs - new Date(s.updatedAt).getTime()) / 60000)
        );
        const cust = customerByPhone.get(s.phone);

        return {
          sessionId: s.id,
          phone: s.phone,
          customerName: cust?.name ?? `WhatsApp ${s.phone.slice(-4)}`,
          state: s.state,
          items,
          itemCount,
          totalCents,
          idleMinutes,
          isAbandoned: idleMinutes >= thresholdMinutes,
          updatedAt: s.updatedAt,
          lastReminderAt: s.lastReminderAt,
        };
      })
      .filter((c) => c.items.length > 0)
      .sort((a, b) => b.idleMinutes - a.idleMinutes);

    return NextResponse.json({
      thresholdMinutes,
      totalActiveCarts: carts.length,
      abandonedCount: carts.filter((c) => c.isAbandoned).length,
      potentialRevenueCents: carts.reduce((acc, c) => acc + c.totalCents, 0),
      carts,
    });
  } catch (err) {
    console.error("GET /api/whatsapp/abandoned-carts error:", err);
    return NextResponse.json(
      { error: "Failed to load abandoned carts" },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = reminderSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid reminder request" },
        { status: 400 }
      );
    }

    const targetPhones = [
      ...(parsed.data.phone ? [normalizePhone(parsed.data.phone)] : []),
      ...(parsed.data.phones?.map(normalizePhone) ?? []),
    ].filter(Boolean);

    if (targetPhones.length === 0) {
      return NextResponse.json(
        { error: "At least one phone number is required" },
        { status: 400 }
      );
    }

    const [allProducts, allCustomers] = await Promise.all([
      db.select().from(products),
      db.select().from(customers),
    ]);
    const productById = new Map(allProducts.map((p) => [p.id, p]));
    const customerByPhone = new Map(allCustomers.map((c) => [c.phone, c]));

    const sentPhones: string[] = [];

    for (const phone of targetPhones) {
      const [session] = await db
        .select()
        .from(whatsappSessions)
        .where(eq(whatsappSessions.phone, phone));

      if (!session || !Array.isArray(session.cartJson) || !session.cartJson.length) {
        continue;
      }

      const cust = customerByPhone.get(phone);
      const lines: string[] = [];
      let totalCents = 0;

      for (const item of session.cartJson) {
        const p = productById.get(item.productId);
        if (!p) continue;
        const lineTotal = p.priceCents * item.qty;
        totalCents += lineTotal;
        lines.push(`• ${p.name} × ${item.qty} (${formatMoney(lineTotal)})`);
      }

      if (!lines.length) continue;

      const greeting = cust?.name ? `Hi ${cust.name}` : "Hi there";
      const messageText =
        parsed.data.customMessage?.trim() ||
        `🛒 *${greeting}, you left items in your ${BUSINESS_NAME} cart!*\n\n` +
          `${lines.join("\n")}\n\n` +
          `Estimated Subtotal: *${formatMoney(totalCents)}*\n\n` +
          `Tap *Checkout* below to complete your order before stock runs out.`;

      await sendWhatsAppMessage({
        to: phone,
        text: messageText,
        buttons: [
          { id: "checkout", title: "Checkout Now" },
          { id: "cart", title: "View Cart" },
          { id: "clear", title: "Clear Cart" },
        ],
        senderRole: "SYSTEM",
        channel: "SIMULATOR",
        attemptCloudApi: true,
      });

      await db
        .update(whatsappSessions)
        .set({ lastReminderAt: new Date() })
        .where(eq(whatsappSessions.id, session.id));

      sentPhones.push(phone);
    }

    return NextResponse.json({
      sentCount: sentPhones.length,
      sentPhones,
    });
  } catch (err) {
    console.error("POST /api/whatsapp/abandoned-carts error:", err);
    return NextResponse.json(
      { error: "Failed to send cart recovery reminder" },
      { status: 500 }
    );
  }
}
