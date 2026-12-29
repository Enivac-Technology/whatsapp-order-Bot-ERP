import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import {
  customers,
  invoices,
  orders,
  whatsappCampaigns,
  whatsappSessions,
  type Customer,
} from "@/db/schema";
import { desc, eq } from "drizzle-orm";
import { sendWhatsAppMessage } from "@/lib/whatsapp/cloud-api";
import { z } from "zod";

const SEGMENTS = [
  "ALL",
  "VIP",
  "WHATSAPP_ACTIVE",
  "INACTIVE",
  "UNPAID_INVOICES",
] as const;

type SegmentKey = (typeof SEGMENTS)[number];

const createCampaignSchema = z.object({
  name: z.string().min(2).max(120),
  segment: z.enum(SEGMENTS),
  messageTemplate: z.string().min(5).max(1500),
});

async function computeSegments() {
  const [allCustomers, allOrders, allInvoices, allSessions] = await Promise.all([
    db.select().from(customers),
    db.select().from(orders),
    db.select().from(invoices),
    db.select().from(whatsappSessions),
  ]);

  const validOrders = allOrders.filter((o) => o.status !== "CANCELLED");
  const ordersByCustomer = new Map<number, typeof validOrders>();
  for (const o of validOrders) {
    const list = ordersByCustomer.get(o.customerId) ?? [];
    list.push(o);
    ordersByCustomer.set(o.customerId, list);
  }

  const orderById = new Map(allOrders.map((o) => [o.id, o]));
  const unpaidCustomerIds = new Set<number>();
  for (const inv of allInvoices) {
    if (inv.status === "UNPAID") {
      const ord = orderById.get(inv.orderId);
      if (ord) unpaidCustomerIds.add(ord.customerId);
    }
  }

  const waPhones = new Set(allSessions.map((s) => s.phone));
  const thirtyDaysAgo = Date.now() - 30 * 86400_000;

  const recipientsBySegment: Record<SegmentKey, Customer[]> = {
    ALL: allCustomers.filter((c) => Boolean(c.phone)),
    VIP: allCustomers.filter((c) => {
      const custOrders = ordersByCustomer.get(c.id) ?? [];
      const totalSpend = custOrders.reduce((acc, o) => acc + o.totalCents, 0);
      return Boolean(c.phone) && (custOrders.length >= 2 || totalSpend >= 10000);
    }),
    WHATSAPP_ACTIVE: allCustomers.filter(
      (c) => Boolean(c.phone) && waPhones.has(c.phone)
    ),
    INACTIVE: allCustomers.filter((c) => {
      if (!c.phone) return false;
      const custOrders = ordersByCustomer.get(c.id) ?? [];
      if (custOrders.length === 0) return true;
      const latest = Math.max(
        ...custOrders.map((o) => new Date(o.createdAt).getTime())
      );
      return latest < thirtyDaysAgo;
    }),
    UNPAID_INVOICES: allCustomers.filter(
      (c) => Boolean(c.phone) && unpaidCustomerIds.has(c.id)
    ),
  };

  return recipientsBySegment;
}

export async function GET() {
  try {
    const [campaigns, segments] = await Promise.all([
      db
        .select()
        .from(whatsappCampaigns)
        .orderBy(desc(whatsappCampaigns.createdAt))
        .limit(20),
      computeSegments(),
    ]);

    const segmentStats = [
      {
        key: "ALL" as SegmentKey,
        label: "All Customers",
        description: "Every customer with a WhatsApp phone number",
        count: segments.ALL.length,
      },
      {
        key: "VIP" as SegmentKey,
        label: "VIP & Repeat Buyers",
        description: "Customers with 2+ orders or $100+ lifetime spend",
        count: segments.VIP.length,
      },
      {
        key: "WHATSAPP_ACTIVE" as SegmentKey,
        label: "WhatsApp Bot Users",
        description: "Customers who have interacted with the WhatsApp bot",
        count: segments.WHATSAPP_ACTIVE.length,
      },
      {
        key: "INACTIVE" as SegmentKey,
        label: "Inactive / Win-Back",
        description: "No orders in the last 30 days",
        count: segments.INACTIVE.length,
      },
      {
        key: "UNPAID_INVOICES" as SegmentKey,
        label: "Unpaid Invoices",
        description: "Customers with an open unpaid invoice",
        count: segments.UNPAID_INVOICES.length,
      },
    ];

    return NextResponse.json({
      campaigns,
      segmentStats,
    });
  } catch (err) {
    console.error("GET /api/whatsapp/campaigns error:", err);
    return NextResponse.json(
      { error: "Failed to load WhatsApp campaigns" },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = createCampaignSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Please provide a campaign name, segment, and message." },
        { status: 400 }
      );
    }

    const { name, segment, messageTemplate } = parsed.data;
    const segments = await computeSegments();
    const recipients = segments[segment] ?? [];

    if (recipients.length === 0) {
      return NextResponse.json(
        { error: "No customers match the selected segment." },
        { status: 400 }
      );
    }

    const [campaign] = await db
      .insert(whatsappCampaigns)
      .values({
        name: name.trim(),
        segment,
        messageTemplate: messageTemplate.trim(),
        recipientCount: recipients.length,
        sentCount: 0,
      })
      .returning();

    let sentCount = 0;
    for (const customer of recipients) {
      const personalized = messageTemplate
        .trim()
        .replace(/\{\{\s*name\s*\}\}/gi, customer.name)
        .replace(/\{\{\s*phone\s*\}\}/gi, customer.phone);

      await sendWhatsAppMessage({
        to: customer.phone,
        text: personalized,
        buttons: [
          { id: "catalog", title: "Browse Catalog" },
          { id: "orders", title: "My Orders" },
        ],
        senderRole: "CAMPAIGN",
        campaignId: campaign.id,
        channel: "SIMULATOR",
        attemptCloudApi: true,
      });
      sentCount += 1;
    }

    const [updatedCampaign] = await db
      .update(whatsappCampaigns)
      .set({ sentCount })
      .where(eq(whatsappCampaigns.id, campaign.id))
      .returning();

    return NextResponse.json({
      campaign: updatedCampaign ?? { ...campaign, sentCount },
      sentCount,
    });
  } catch (err) {
    console.error("POST /api/whatsapp/campaigns error:", err);
    return NextResponse.json(
      { error: "Failed to launch broadcast campaign" },
      { status: 500 }
    );
  }
}
