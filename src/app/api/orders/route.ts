import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { customers, invoices, orderItems, orders } from "@/db/schema";
import { desc } from "drizzle-orm";
import { z } from "zod";
import { createOrderWithInvoice } from "@/lib/erp/order-service";

const createOrderSchema = z.object({
  customerId: z.number().int().positive(),
  shippingAddress: z.string().optional().default(""),
  notes: z.string().optional().default(""),
  items: z
    .array(
      z.object({
        productId: z.number().int().positive(),
        quantity: z.number().int().positive(),
      })
    )
    .min(1),
});

export async function GET() {
  try {
    const [allOrders, allItems, allCustomers, allInvoices] = await Promise.all([
      db.select().from(orders).orderBy(desc(orders.createdAt)),
      db.select().from(orderItems),
      db.select().from(customers),
      db.select().from(invoices),
    ]);

    const customerMap = new Map(allCustomers.map((c) => [c.id, c]));
    const invoiceByOrderId = new Map(allInvoices.map((i) => [i.orderId, i]));
    const itemsByOrderId = new Map<number, typeof allItems>();

    for (const item of allItems) {
      const list = itemsByOrderId.get(item.orderId) ?? [];
      list.push(item);
      itemsByOrderId.set(item.orderId, list);
    }

    const enriched = allOrders.map((o) => ({
      ...o,
      customer: customerMap.get(o.customerId) ?? null,
      items: itemsByOrderId.get(o.id) ?? [],
      invoice: invoiceByOrderId.get(o.id) ?? null,
    }));

    return NextResponse.json({ orders: enriched });
  } catch (err) {
    console.error("GET /api/orders error:", err);
    return NextResponse.json(
      { error: "Failed to fetch orders" },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = createOrderSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid order payload" },
        { status: 400 }
      );
    }

    const result = await createOrderWithInvoice({
      ...parsed.data,
      source: "ERP_MANUAL",
    });

    return NextResponse.json(result, { status: 201 });
  } catch (err) {
    console.error("POST /api/orders error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to create order" },
      { status: 400 }
    );
  }
}
