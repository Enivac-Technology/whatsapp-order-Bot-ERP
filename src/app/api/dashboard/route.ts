import { NextResponse } from "next/server";
import { db } from "@/db";
import {
  customers,
  invoices,
  orderItems,
  orders,
  products,
  whatsappMessages,
  whatsappSessions,
} from "@/db/schema";
import { desc } from "drizzle-orm";

export async function GET() {
  try {
    const [
      allProducts,
      allOrders,
      allOrderItems,
      allInvoices,
      allCustomers,
      allSessions,
      recentMessagesRaw,
    ] = await Promise.all([
      db.select().from(products),
      db.select().from(orders).orderBy(desc(orders.createdAt)),
      db.select().from(orderItems),
      db.select().from(invoices).orderBy(desc(invoices.createdAt)),
      db.select().from(customers),
      db.select().from(whatsappSessions),
      db
        .select()
        .from(whatsappMessages)
        .orderBy(desc(whatsappMessages.createdAt))
        .limit(50),
    ]);

    const customerById = new Map(allCustomers.map((c) => [c.id, c]));
    const customerByPhone = new Map(allCustomers.map((c) => [c.phone, c]));
    const productById = new Map(allProducts.map((p) => [p.id, p]));
    const invoiceByOrderId = new Map(allInvoices.map((inv) => [inv.orderId, inv]));

    // Item counts per order
    const itemCountByOrderId = new Map<number, number>();
    for (const item of allOrderItems) {
      itemCountByOrderId.set(
        item.orderId,
        (itemCountByOrderId.get(item.orderId) ?? 0) + item.quantity
      );
    }

    const validOrders = allOrders.filter((o) => o.status !== "CANCELLED");
    const totalRevenueCents = validOrders.reduce(
      (acc, o) => acc + o.totalCents,
      0
    );
    const avgOrderValueCents =
      validOrders.length > 0
        ? Math.round(totalRevenueCents / validOrders.length)
        : 0;

    const activeOrdersCount = allOrders.filter(
      (o) => !["DELIVERED", "CANCELLED"].includes(o.status)
    ).length;
    const deliveredOrdersCount = allOrders.filter(
      (o) => o.status === "DELIVERED"
    ).length;
    const cancelledOrdersCount = allOrders.filter(
      (o) => o.status === "CANCELLED"
    ).length;

    const whatsappOrders = validOrders.filter((o) => o.source === "WHATSAPP");
    const manualOrders = validOrders.filter((o) => o.source === "ERP_MANUAL");

    const whatsappOrdersCount = allOrders.filter(
      (o) => o.source === "WHATSAPP"
    ).length;
    const manualOrdersCount = allOrders.filter(
      (o) => o.source === "ERP_MANUAL"
    ).length;

    const whatsappRevenueCents = whatsappOrders.reduce(
      (acc, o) => acc + o.totalCents,
      0
    );
    const manualRevenueCents = manualOrders.reduce(
      (acc, o) => acc + o.totalCents,
      0
    );

    const now = new Date();
    const paidInvoices = allInvoices.filter((i) => i.status === "PAID");
    const unpaidInvoices = allInvoices.filter((i) => i.status === "UNPAID");
    const paidRevenueCents = paidInvoices.reduce(
      (acc, i) => acc + i.totalCents,
      0
    );
    const unpaidInvoicesCents = unpaidInvoices.reduce(
      (acc, i) => acc + i.totalCents,
      0
    );
    const overdueInvoicesCount = unpaidInvoices.filter(
      (i) => new Date(i.dueDate) < now
    ).length;

    const totalBillableCents = paidRevenueCents + unpaidInvoicesCents;
    const collectionRate =
      totalBillableCents > 0
        ? Math.round((paidRevenueCents / totalBillableCents) * 100)
        : 100;

    const fulfillmentRate =
      validOrders.length > 0
        ? Math.round((deliveredOrdersCount / validOrders.length) * 100)
        : 0;

    const activeProducts = allProducts.filter((p) => p.active);
    const lowStockProducts = activeProducts
      .filter((p) => p.stockQty <= p.lowStockThreshold)
      .sort((a, b) => a.stockQty - b.stockQty);
    const outOfStockCount = activeProducts.filter((p) => p.stockQty === 0).length;
    const inventoryValueCents = activeProducts.reduce(
      (acc, p) => acc + p.priceCents * p.stockQty,
      0
    );

    // Order status breakdown
    const statuses = [
      "PENDING",
      "CONFIRMED",
      "PROCESSING",
      "SHIPPED",
      "DELIVERED",
      "CANCELLED",
    ] as const;
    const statusBreakdown = statuses.map((status) => {
      const matching = allOrders.filter((o) => o.status === status);
      return {
        status,
        count: matching.length,
        totalCents: matching.reduce((acc, o) => acc + o.totalCents, 0),
      };
    });

    // 7-day daily trend
    const dailyMap = new Map<
      string,
      {
        dateKey: string;
        label: string;
        revenueCents: number;
        ordersCount: number;
        whatsappCount: number;
        manualCount: number;
      }
    >();

    for (let i = 6; i >= 0; i--) {
      const d = new Date(now);
      d.setHours(0, 0, 0, 0);
      d.setDate(d.getDate() - i);
      const dateKey = d.toISOString().slice(0, 10);
      const label = d.toLocaleDateString("en-US", {
        weekday: "short",
        month: "short",
        day: "numeric",
      });
      dailyMap.set(dateKey, {
        dateKey,
        label,
        revenueCents: 0,
        ordersCount: 0,
        whatsappCount: 0,
        manualCount: 0,
      });
    }

    for (const o of validOrders) {
      const d = new Date(o.createdAt);
      const dateKey = d.toISOString().slice(0, 10);
      const bucket = dailyMap.get(dateKey);
      if (bucket) {
        bucket.revenueCents += o.totalCents;
        bucket.ordersCount += 1;
        if (o.source === "WHATSAPP") {
          bucket.whatsappCount += 1;
        } else {
          bucket.manualCount += 1;
        }
      }
    }
    const dailyTrend = Array.from(dailyMap.values());

    // Top selling products (from non-cancelled orders)
    const cancelledOrderIds = new Set(
      allOrders.filter((o) => o.status === "CANCELLED").map((o) => o.id)
    );
    const productSalesMap = new Map<
      number,
      {
        productId: number;
        sku: string;
        name: string;
        category: string;
        unitsSold: number;
        revenueCents: number;
        stockQty: number;
        unit: string;
      }
    >();

    for (const item of allOrderItems) {
      if (cancelledOrderIds.has(item.orderId)) continue;
      const existing = productSalesMap.get(item.productId);
      const prod = productById.get(item.productId);
      if (existing) {
        existing.unitsSold += item.quantity;
        existing.revenueCents += item.lineTotalCents;
      } else {
        productSalesMap.set(item.productId, {
          productId: item.productId,
          sku: item.skuSnapshot,
          name: item.productNameSnapshot,
          category: prod?.category ?? "General",
          unitsSold: item.quantity,
          revenueCents: item.lineTotalCents,
          stockQty: prod?.stockQty ?? 0,
          unit: prod?.unit ?? "pcs",
        });
      }
    }
    const topProducts = Array.from(productSalesMap.values())
      .sort((a, b) => b.revenueCents - a.revenueCents)
      .slice(0, 5);

    // Top customers by total spend (non-cancelled orders)
    const customerSpendMap = new Map<
      number,
      {
        id: number;
        name: string;
        phone: string;
        ordersCount: number;
        totalSpentCents: number;
        lastOrderAt: string;
      }
    >();

    for (const o of validOrders) {
      const cust = customerById.get(o.customerId);
      const existing = customerSpendMap.get(o.customerId);
      const createdAtStr = new Date(o.createdAt).toISOString();
      if (existing) {
        existing.ordersCount += 1;
        existing.totalSpentCents += o.totalCents;
        if (createdAtStr > existing.lastOrderAt) {
          existing.lastOrderAt = createdAtStr;
        }
      } else {
        customerSpendMap.set(o.customerId, {
          id: o.customerId,
          name: cust?.name ?? "Unknown",
          phone: cust?.phone ?? "",
          ordersCount: 1,
          totalSpentCents: o.totalCents,
          lastOrderAt: createdAtStr,
        });
      }
    }
    const topCustomers = Array.from(customerSpendMap.values())
      .sort((a, b) => b.totalSpentCents - a.totalSpentCents)
      .slice(0, 5);

    // Category breakdown
    const categoryMap = new Map<
      string,
      { category: string; skuCount: number; stockUnits: number; valueCents: number }
    >();
    for (const p of activeProducts) {
      const cat = p.category || "General";
      const existing = categoryMap.get(cat);
      if (existing) {
        existing.skuCount += 1;
        existing.stockUnits += p.stockQty;
        existing.valueCents += p.priceCents * p.stockQty;
      } else {
        categoryMap.set(cat, {
          category: cat,
          skuCount: 1,
          stockUnits: p.stockQty,
          valueCents: p.priceCents * p.stockQty,
        });
      }
    }
    const categoryBreakdown = Array.from(categoryMap.values()).sort(
      (a, b) => b.valueCents - a.valueCents
    );

    // WhatsApp Bot activity & Abandoned Carts
    const activeSessionsCount = allSessions.filter(
      (s) => s.state !== "IDLE" || (Array.isArray(s.cartJson) && s.cartJson.length > 0)
    ).length;
    const activeCartsCount = allSessions.filter(
      (s) => Array.isArray(s.cartJson) && s.cartJson.length > 0
    ).length;
    const pausedSessionsCount = allSessions.filter((s) => s.botPaused).length;
    const nowMs = now.getTime();

    const abandonedCarts = allSessions
      .filter((s) => Array.isArray(s.cartJson) && s.cartJson.length > 0)
      .map((s) => {
        const items = s.cartJson
          .map((ci) => {
            const p = productById.get(ci.productId);
            if (!p) return null;
            return {
              name: p.name,
              qty: ci.qty,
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
          itemCount,
          totalCents,
          idleMinutes,
          isAbandoned: idleMinutes >= 120,
          lastReminderAt: s.lastReminderAt,
        };
      })
      .filter((c) => c.itemCount > 0)
      .sort((a, b) => b.idleMinutes - a.idleMinutes)
      .slice(0, 5);
    const inboundMessagesCount = recentMessagesRaw.filter(
      (m) => m.direction === "INBOUND"
    ).length;
    const outboundMessagesCount = recentMessagesRaw.filter(
      (m) => m.direction === "OUTBOUND"
    ).length;

    const recentMessages = recentMessagesRaw.slice(0, 6).map((m) => {
      const cust = customerByPhone.get(m.phone);
      return {
        id: m.id,
        phone: m.phone,
        customerName: cust?.name ?? null,
        direction: m.direction,
        body: m.body,
        channel: m.channel,
        createdAt: m.createdAt,
      };
    });

    // Unpaid invoices spotlight
    const orderById = new Map(allOrders.map((o) => [o.id, o]));
    const pendingInvoices = unpaidInvoices
      .sort(
        (a, b) => new Date(a.dueDate).getTime() - new Date(b.dueDate).getTime()
      )
      .slice(0, 5)
      .map((inv) => {
        const order = orderById.get(inv.orderId);
        const cust = order ? customerById.get(order.customerId) : undefined;
        return {
          id: inv.id,
          invoiceNumber: inv.invoiceNumber,
          orderNumber: order?.orderNumber ?? "—",
          customerName: cust?.name ?? "Unknown",
          totalCents: inv.totalCents,
          dueDate: inv.dueDate,
          isOverdue: new Date(inv.dueDate) < now,
        };
      });

    // Recent orders enriched
    const recentOrders = allOrders.slice(0, 10).map((o) => {
      const inv = invoiceByOrderId.get(o.id);
      return {
        ...o,
        customerName: customerById.get(o.customerId)?.name ?? "Unknown",
        customerPhone: customerById.get(o.customerId)?.phone ?? "",
        itemCount: itemCountByOrderId.get(o.id) ?? 0,
        invoiceStatus: inv?.status ?? null,
      };
    });

    return NextResponse.json({
      generatedAt: now.toISOString(),
      kpis: {
        totalRevenueCents,
        paidRevenueCents,
        unpaidInvoicesCents,
        unpaidInvoicesCount: unpaidInvoices.length,
        overdueInvoicesCount,
        avgOrderValueCents,
        activeOrdersCount,
        deliveredOrdersCount,
        cancelledOrdersCount,
        whatsappOrdersCount,
        manualOrdersCount,
        whatsappRevenueCents,
        manualRevenueCents,
        totalOrdersCount: allOrders.length,
        customersCount: allCustomers.length,
        productsCount: activeProducts.length,
        lowStockCount: lowStockProducts.length,
        outOfStockCount,
        inventoryValueCents,
        collectionRate,
        fulfillmentRate,
        activeSessionsCount,
        activeCartsCount,
        pausedSessionsCount,
        recentMessagesCount: recentMessagesRaw.length,
        inboundMessagesCount,
        outboundMessagesCount,
      },
      dailyTrend,
      statusBreakdown,
      topProducts,
      topCustomers,
      categoryBreakdown,
      recentMessages,
      abandonedCarts,
      pendingInvoices,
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
