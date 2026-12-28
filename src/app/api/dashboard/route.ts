import { NextResponse } from "next/server";
import { db } from "@/db";
import { customers, invoices, orders, products } from "@/db/schema";
import { desc, eq } from "drizzle-orm";

export async function GET() {
  try {
    const [allProducts, allOrders, allInvoices, allCustomers] =
      await Promise.all([
        db.select().from(products),
        db.select().from(orders).orderBy(desc(orders.createdAt)),
        db.select().from(invoices),
        db.select().from(customers),
      ]);

    const customerById = new Map(allCustomers.map((c) => [c.id, c]));

    const totalRevenueCents = allOrders
      .filter((o) => o.status !== "CANCELLED")
      .reduce((acc, o) => acc + o.totalCents, 0);

    const activeOrdersCount = allOrders.filter(
      (o) => !["DELIVERED", "CANCELLED"].includes(o.status)
    ).length;

    const whatsappOrdersCount = allOrders.filter(
      (o) => o.source === "WHATSAPP"
    ).length;

    const unpaidInvoicesCents = allInvoices
      .filter((i) => i.status === "UNPAID")
      .reduce((acc, i) => acc + i.totalCents, 0);

    const lowStockProducts = allProducts
      .filter((p) => p.active && p.stockQty <= p.lowStockThreshold)
      .sort((a, b) => a.stockQty - b.stockQty);

    const recentOrders = allOrders.slice(0, 8).map((o) => ({
      ...o,
      customerName: customerById.get(o.customerId)?.name ?? "Unknown",
      customerPhone: customerById.get(o.customerId)?.phone ?? "",
    }));

    return NextResponse.json({
      kpis: {
        totalRevenueCents,
        activeOrdersCount,
        whatsappOrdersCount,
        totalOrdersCount: allOrders.length,
        customersCount: allCustomers.length,
        productsCount: allProducts.filter((p) => p.active).length,
        lowStockCount: lowStockProducts.length,
        unpaidInvoicesCents,
      },
      lowStockProducts,
      recentOrders,
    });
  } catch (err) {
    console.error("GET /api/dashboard error:", err);
    return NextResponse.json(
      {
        error:
          "Database connection failed. Check DATABASE_URL in .env and run pnpm db:push.",
      },
      { status: 500 }
    );
  }
}
