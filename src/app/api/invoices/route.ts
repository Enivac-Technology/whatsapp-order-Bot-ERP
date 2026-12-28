import { NextResponse } from "next/server";
import { db } from "@/db";
import { customers, invoices, orderItems, orders } from "@/db/schema";
import { desc } from "drizzle-orm";

export async function GET() {
  try {
    const [allInvoices, allOrders, allCustomers, allItems] = await Promise.all([
      db.select().from(invoices).orderBy(desc(invoices.createdAt)),
      db.select().from(orders),
      db.select().from(customers),
      db.select().from(orderItems),
    ]);

    const orderMap = new Map(allOrders.map((o) => [o.id, o]));
    const customerMap = new Map(allCustomers.map((c) => [c.id, c]));
    const itemsByOrder = new Map<number, typeof allItems>();

    for (const item of allItems) {
      const list = itemsByOrder.get(item.orderId) ?? [];
      list.push(item);
      itemsByOrder.set(item.orderId, list);
    }

    const enriched = allInvoices.map((inv) => {
      const order = orderMap.get(inv.orderId) ?? null;
      const customer = order ? customerMap.get(order.customerId) ?? null : null;
      const items = order ? itemsByOrder.get(order.id) ?? [] : [];
      return { ...inv, order, customer, items };
    });

    return NextResponse.json({ invoices: enriched });
  } catch (err) {
    console.error("GET /api/invoices error:", err);
    return NextResponse.json(
      { error: "Failed to fetch invoices" },
      { status: 500 }
    );
  }
}
