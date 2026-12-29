import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { customers, whatsappMessages, whatsappSessions } from "@/db/schema";
import { asc, desc, eq } from "drizzle-orm";
import { normalizePhone } from "@/lib/format";
import { processInboundWhatsAppMessage } from "@/lib/whatsapp/bot-engine";
import { isCloudApiConfigured } from "@/lib/whatsapp/cloud-api";

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const rawPhone = searchParams.get("phone");

    const allCustomers = await db
      .select()
      .from(customers)
      .orderBy(desc(customers.createdAt));

    const phone = rawPhone
      ? normalizePhone(rawPhone)
      : allCustomers[0]?.phone || "+94771234567";

    const messages = await db
      .select()
      .from(whatsappMessages)
      .where(eq(whatsappMessages.phone, phone))
      .orderBy(asc(whatsappMessages.createdAt));

    const [session] = await db
      .select()
      .from(whatsappSessions)
      .where(eq(whatsappSessions.phone, phone));

    return NextResponse.json({
      phone,
      messages,
      session: session ?? null,
      customers: allCustomers,
      cloudApiConfigured: isCloudApiConfigured(),
    });
  } catch (err) {
    console.error("GET /api/whatsapp/simulate error:", err);
    return NextResponse.json(
      { error: "Failed to load simulator state. Is DATABASE_URL configured?" },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      phone?: string;
      text?: string;
      buttonId?: string;
      profileName?: string;
    };

    if (!body.phone || (!body.text && !body.buttonId)) {
      return NextResponse.json(
        { error: "phone and text (or buttonId) are required" },
        { status: 400 }
      );
    }

    const result = await processInboundWhatsAppMessage({
      phone: body.phone,
      text: body.text || body.buttonId || "",
      buttonId: body.buttonId,
      profileName: body.profileName,
      channel: "SIMULATOR",
    });

    const phone = normalizePhone(body.phone);
    const messages = await db
      .select()
      .from(whatsappMessages)
      .where(eq(whatsappMessages.phone, phone))
      .orderBy(asc(whatsappMessages.createdAt));

    const [session] = await db
      .select()
      .from(whatsappSessions)
      .where(eq(whatsappSessions.phone, phone));

    return NextResponse.json({
      ok: true,
      customer: result.customer,
      outbound: result.outbound,
      paused: result.paused,
      session: session ?? null,
      messages,
    });
  } catch (err) {
    console.error("POST /api/whatsapp/simulate error:", err);
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : "Failed to process message",
      },
      { status: 500 }
    );
  }
}
