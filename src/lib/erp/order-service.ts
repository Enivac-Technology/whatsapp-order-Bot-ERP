import { db } from "@/db";
import {
  customers,
  invoices,
  orderItems,
  orders,
  products,
  type Order,
} from "@/db/schema";
import { desc, eq, sql } from "drizzle-orm";
import { formatMoney, getTaxRate } from "@/lib/format";
import { sendWhatsAppMessage } from "@/lib/whatsapp/cloud-api";

export interface CreateOrderItemInput {
  productId: number;
  quantity: number;
}

export interface CreateOrderInput {
  customerId: number;
  items: CreateOrderItemInput[];
  shippingAddress?: string;
  notes?: string;
  source: "WHATSAPP" | "ERP_MANUAL";
}

async function generateNextNumber(
  prefix: "ORD" | "INV",
  table: typeof orders | typeof invoices
): Promise<string> {
  if (table === orders) {
    const [latest] = await db
      .select({ id: orders.id })
      .from(orders)
      .orderBy(desc(orders.id))
      .limit(1);
    const nextNum = 1001 + (latest?.id ?? 0);
    return `${prefix}-${nextNum}`;
  }
  const [latest] = await db
    .select({ id: invoices.id })
    .from(invoices)
    .orderBy(desc(invoices.id))
    .limit(1);
  const nextNum = 1001 + (latest?.id ?? 0);
  return `${prefix}-${nextNum}`;
}

export async function createOrderWithInvoice(input: CreateOrderInput) {
  if (!input.items.length) {
    throw new Error("Order must contain at least one item.");
  }

  return await db.transaction(async (tx) => {
    const [customer] = await tx
      .select()
      .from(customers)
      .where(eq(customers.id, input.customerId));

    if (!customer) {
      throw new Error("Customer not found.");
    }

    const preparedItems: Array<{
      productId: number;
      skuSnapshot: string;
      productNameSnapshot: string;
      quantity: number;
      unitPriceCents: number;
      lineTotalCents: number;
    }> = [];

    let subtotalCents = 0;

    for (const item of input.items) {
      if (item.quantity <= 0) {
        throw new Error("Item quantity must be greater than zero.");
      }

      const [product] = await tx
        .select()
        .from(products)
        .where(eq(products.id, item.productId));

      if (!product || !product.active) {
        throw new Error(`Product #${item.productId} is unavailable.`);
      }

      if (product.stockQty < item.quantity) {
        throw new Error(
          `Insufficient stock for ${product.name} (requested ${item.quantity}, available ${product.stockQty}).`
        );
      }

      // Decrement inventory atomically
      await tx
        .update(products)
        .set({
          stockQty: sql`${products.stockQty} - ${item.quantity}`,
          updatedAt: new Date(),
        })
        .where(eq(products.id, product.id));

      const lineTotalCents = product.priceCents * item.quantity;
      subtotalCents += lineTotalCents;

      preparedItems.push({
        productId: product.id,
        skuSnapshot: product.sku,
        productNameSnapshot: product.name,
        quantity: item.quantity,
        unitPriceCents: product.priceCents,
        lineTotalCents,
      });
    }

    const taxCents = Math.round(subtotalCents * getTaxRate());
    const totalCents = subtotalCents + taxCents;

    const orderNumber = await generateNextNumber("ORD", orders);
    const invoiceNumber = await generateNextNumber("INV", invoices);

    const [createdOrder] = await tx
      .insert(orders)
      .values({
        orderNumber,
        customerId: customer.id,
        status: "PENDING",
        source: input.source,
        subtotalCents,
        taxCents,
        totalCents,
        shippingAddress: input.shippingAddress || customer.address || "",
        notes: input.notes || "",
      })
      .returning();

    const createdItems = await tx
      .insert(orderItems)
      .values(
        preparedItems.map((pi) => ({
          orderId: createdOrder.id,
          ...pi,
        }))
      )
      .returning();

    const dueDate = new Date(Date.now() + 14 * 86400_000);
    const [createdInvoice] = await tx
      .insert(invoices)
      .values({
        invoiceNumber,
        orderId: createdOrder.id,
        status: "UNPAID",
        subtotalCents,
        taxCents,
        totalCents,
        dueDate,
      })
      .returning();

    return {
      order: createdOrder,
      items: createdItems,
      invoice: createdInvoice,
      customer,
    };
  });
}

export interface UpdateOrderStatusOptions {
  trackingNumber?: string;
  trackingUrl?: string;
  notifyCustomer?: boolean;
}

export async function updateOrderStatusWithNotification(
  orderId: number,
  nextStatus: Order["status"],
  options: UpdateOrderStatusOptions = {}
) {
  const { trackingNumber, trackingUrl, notifyCustomer = true } = options;

  const result = await db.transaction(async (tx) => {
    const [existing] = await tx
      .select()
      .from(orders)
      .where(eq(orders.id, orderId));

    if (!existing) {
      throw new Error("Order not found.");
    }

    // Restock items if cancelling an active order
    if (nextStatus === "CANCELLED" && existing.status !== "CANCELLED") {
      const items = await tx
        .select()
        .from(orderItems)
        .where(eq(orderItems.orderId, orderId));

      for (const item of items) {
        await tx
          .update(products)
          .set({
            stockQty: sql`${products.stockQty} + ${item.quantity}`,
            updatedAt: new Date(),
          })
          .where(eq(products.id, item.productId));
      }

      await tx
        .update(invoices)
        .set({ status: "VOID" })
        .where(eq(invoices.orderId, orderId));
    }

    const nextTrackingNumber =
      trackingNumber !== undefined
        ? trackingNumber.trim()
        : existing.trackingNumber;
    const nextTrackingUrl =
      trackingUrl !== undefined ? trackingUrl.trim() : existing.trackingUrl;

    const [updated] = await tx
      .update(orders)
      .set({
        status: nextStatus,
        trackingNumber: nextTrackingNumber,
        trackingUrl: nextTrackingUrl,
        updatedAt: new Date(),
      })
      .where(eq(orders.id, orderId))
      .returning();

    const [customer] = await tx
      .select()
      .from(customers)
      .where(eq(customers.id, existing.customerId));

    return { order: updated, customer };
  });

  // Notify customer on WhatsApp (persisted for simulator & sent via Cloud API if configured)
  if (notifyCustomer && result.customer?.phone) {
    const trackingLines: string[] = [];
    if (result.order.trackingNumber) {
      trackingLines.push(`🔖 Tracking #: *${result.order.trackingNumber}*`);
    }
    if (result.order.trackingUrl) {
      trackingLines.push(`🔗 Track package: ${result.order.trackingUrl}`);
    }
    const trackingBlock =
      trackingLines.length > 0 ? `\n\n${trackingLines.join("\n")}` : "";

    const statusMessages: Record<Order["status"], string> = {
      PENDING: `🕒 Order *${result.order.orderNumber}* is marked as *PENDING*.`,
      CONFIRMED: `✅ Good news! Your order *${result.order.orderNumber}* (${formatMoney(result.order.totalCents)}) has been *CONFIRMED* and is queued for preparation.`,
      PROCESSING: `📦 Your order *${result.order.orderNumber}* is now being *PACKED & PROCESSED* at our warehouse.`,
      SHIPPED: `🚚 Your order *${result.order.orderNumber}* has been *SHIPPED*!\n📍 Delivery address: ${result.order.shippingAddress || "On file"}${trackingBlock}`,
      DELIVERED: `🎉 Your order *${result.order.orderNumber}* has been *DELIVERED*! Thank you for ordering with us.${trackingBlock}`,
      CANCELLED: `❌ Your order *${result.order.orderNumber}* has been *CANCELLED* and inventory has been released.`,
    };

    await sendWhatsAppMessage({
      to: result.customer.phone,
      text: statusMessages[nextStatus],
      buttons: [
        { id: "orders", title: "My Orders" },
        { id: "catalog", title: "Browse Catalog" },
      ],
      orderNumber: result.order.orderNumber,
      trackingUrl: result.order.trackingUrl || undefined,
      senderRole: "SYSTEM",
      channel: "SIMULATOR",
      attemptCloudApi: true,
    });
  }

  return result.order;
}
