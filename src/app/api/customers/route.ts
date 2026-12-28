import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { customers, orders } from "@/db/schema";
import { desc } from "drizzle-orm";
import { z } from "zod";
import { normalizePhone } from "@/lib/format";

const createCustomerSchema = z.object({
  name: z.string().min(2).max(120),
  phone: z.string().min(6).max(30),
  email: z.string().optional().default(""),
  address: z.string().optional().default(""),
  notes: z.string().optional().default(""),
});

export async function GET() {
  try {
    const [allCustomers, allOrders] = await Promise.all([
      db.select().from(customers).orderBy(desc(customers.createdAt)),
      db.select().from(orders),
    ]);

    const statsByCustomer = new Map<
      number,
      { orderCount: number; totalSpentCents: number }
    >();

    for (const o of allOrders) {
      if (o.status === "CANCELLED") continue;
      const cur = statsByCustomer.get(o.customerId) ?? {
        orderCount: 0,
        totalSpentCents: 0,
      };
      cur.orderCount += 1;
      cur.totalSpentCents += o.totalCents;
      statsByCustomer.set(o.customerId, cur);
    }

    const enriched = allCustomers.map((c) => ({
      ...c,
      orderCount: statsByCustomer.get(c.id)?.orderCount ?? 0,
      totalSpentCents: statsByCustomer.get(c.id)?.totalSpentCents ?? 0,
    }));

    return NextResponse.json({ customers: enriched });
  } catch (err) {
    console.error("GET /api/customers error:", err);
    return NextResponse.json(
      { error: "Failed to fetch customers" },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = createCustomerSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid customer payload" },
        { status: 400 }
      );
    }

    const phone = normalizePhone(parsed.data.phone);
    const [created] = await db
      .insert(customers)
      .values({
        ...parsed.data,
        phone,
      })
      .returning();

    return NextResponse.json({ customer: created }, { status: 201 });
  } catch (err) {
    console.error("POST /api/customers error:", err);
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Failed to create customer (phone may already exist)",
      },
      { status: 400 }
    );
  }
}
