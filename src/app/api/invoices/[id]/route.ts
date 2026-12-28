import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { customers, invoices, orders } from "@/db/schema";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { formatMoney } from "@/lib/format";
import { sendWhatsAppMessage } from "@/lib/whatsapp/cloud-api";

const updateInvoiceSchema = z.object({
  status: z.enum(["UNPAID", "PAID", "VOID"]),
});

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const invoiceId = parseInt(id, 10);
    if (Number.isNaN(invoiceId)) {
      return NextResponse.json(
        { error: "Invalid invoice ID" },
        { status: 400 }
      );
    }

    const body = await req.json();
    const parsed = updateInvoiceSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid invoice status" },
        { status: 400 }
      );
    }

    const [updated] = await db
      .update(invoices)
      .set({
        status: parsed.data.status,
        paidAt: parsed.data.status === "PAID" ? new Date() : null,
      })
      .where(eq(invoices.id, invoiceId))
      .returning();

    if (!updated) {
      return NextResponse.json({ error: "Invoice not found" }, { status: 404 });
    }

    if (parsed.data.status === "PAID") {
      const [order] = await db
        .select()
        .from(orders)
        .where(eq(orders.id, updated.orderId));
      if (order) {
        const [customer] = await db
          .select()
          .from(customers)
          .where(eq(customers.id, order.customerId));
        if (customer?.phone) {
          await sendWhatsAppMessage({
            to: customer.phone,
            text: `💳 Payment received! Invoice *${updated.invoiceNumber}* (${formatMoney(updated.totalCents)}) for order *${order.orderNumber}* is now marked *PAID*. Thank you!`,
            channel: "SIMULATOR",
            attemptCloudApi: true,
          });
        }
      }
    }

    return NextResponse.json({ invoice: updated });
  } catch (err) {
    console.error("PATCH /api/invoices/[id] error:", err);
    return NextResponse.json(
      { error: "Failed to update invoice" },
      { status: 500 }
    );
  }
}
