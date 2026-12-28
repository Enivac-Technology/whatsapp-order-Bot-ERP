import { db } from "@/db";
import {
  customers,
  invoices,
  orders,
  products,
  whatsappMessages,
  whatsappSessions,
  type CartItem,
  type QuickReplyButton,
} from "@/db/schema";
import { asc, desc, eq } from "drizzle-orm";
import {
  BUSINESS_NAME,
  formatMoney,
  getTaxRate,
  normalizePhone,
} from "@/lib/format";
import { createOrderWithInvoice } from "@/lib/erp/order-service";
import { sendWhatsAppMessage } from "@/lib/whatsapp/cloud-api";

export interface InboundMessageInput {
  phone: string;
  text: string;
  buttonId?: string;
  profileName?: string;
  channel: "CLOUD_API" | "SIMULATOR";
  providerMessageId?: string;
}

interface BotReply {
  text: string;
  buttons?: QuickReplyButton[];
  orderNumber?: string;
  invoiceNumber?: string;
}

async function getOrCreateCustomerAndSession(
  rawPhone: string,
  profileName?: string
) {
  const phone = normalizePhone(rawPhone);
  let [customer] = await db
    .select()
    .from(customers)
    .where(eq(customers.phone, phone));

  if (!customer) {
    const defaultName = profileName?.trim() || `WhatsApp ${phone.slice(-4)}`;
    [customer] = await db
      .insert(customers)
      .values({
        name: defaultName,
        phone,
      })
      .returning();
  }

  let [session] = await db
    .select()
    .from(whatsappSessions)
    .where(eq(whatsappSessions.phone, phone));

  if (!session) {
    [session] = await db
      .insert(whatsappSessions)
      .values({
        phone,
        customerId: customer.id,
        state: "IDLE",
        cartJson: [],
      })
      .returning();
  }

  return { phone, customer, session };
}

async function buildCartSummary(cart: CartItem[]) {
  if (!cart.length) {
    return { lines: [], subtotalCents: 0, taxCents: 0, totalCents: 0 };
  }

  const allProducts = await db.select().from(products);
  const byId = new Map(allProducts.map((p) => [p.id, p]));

  const lines: string[] = [];
  let subtotalCents = 0;

  for (const item of cart) {
    const p = byId.get(item.productId);
    if (!p) continue;
    const lineTotal = p.priceCents * item.qty;
    subtotalCents += lineTotal;
    lines.push(
      `• ${p.name} (${p.sku}) × ${item.qty} = ${formatMoney(lineTotal)}`
    );
  }

  const taxCents = Math.round(subtotalCents * getTaxRate());
  const totalCents = subtotalCents + taxCents;
  return { lines, subtotalCents, taxCents, totalCents };
}

export async function processInboundWhatsAppMessage(
  input: InboundMessageInput
) {
  const { phone, customer, session } = await getOrCreateCustomerAndSession(
    input.phone,
    input.profileName
  );

  const rawText = (input.buttonId || input.text || "").trim();

  // Save inbound message log
  await db.insert(whatsappMessages).values({
    phone,
    direction: "INBOUND",
    body: input.text || rawText,
    providerMessageId: input.providerMessageId ?? null,
    channel: input.channel,
  });

  const lower = rawText.toLowerCase();
  const cart: CartItem[] = Array.isArray(session.cartJson)
    ? [...session.cartJson]
    : [];

  let reply: BotReply;

  // Global cancel / reset / menu commands
  if (
    ["hi", "hello", "hey", "start", "menu"].includes(lower) ||
    lower === "main_menu"
  ) {
    await db
      .update(whatsappSessions)
      .set({ state: "IDLE", updatedAt: new Date() })
      .where(eq(whatsappSessions.id, session.id));

    reply = {
      text:
        `👋 Welcome to *${BUSINESS_NAME}*, ${customer.name}!\n\n` +
        `Order directly from our live ERP inventory:\n` +
        `• Tap *Browse Catalog* or type \`catalog\`\n` +
        `• Add items with \`add <SKU> <qty>\` (e.g. \`add COF-001 2\`)\n` +
        `• Type \`cart\`, \`checkout\`, or \`orders\` anytime.`,
      buttons: [
        { id: "catalog", title: "Browse Catalog" },
        { id: "cart", title: "View Cart" },
        { id: "orders", title: "My Orders" },
      ],
    };
  } else if (lower === "help") {
    reply = {
      text:
        `📖 *Order Bot Commands*\n\n` +
        `• \`catalog\` — View in-stock products\n` +
        `• \`add <SKU or #> [qty]\` — Add item to cart\n` +
        `• \`remove <SKU or #>\` — Remove item from cart\n` +
        `• \`cart\` — View current cart\n` +
        `• \`checkout\` — Complete your order\n` +
        `• \`orders\` — Track your recent orders\n` +
        `• \`status ORD-1001\` — Check specific order\n` +
        `• \`clear\` — Empty cart`,
      buttons: [
        { id: "catalog", title: "Browse Catalog" },
        { id: "cart", title: "View Cart" },
        { id: "orders", title: "My Orders" },
      ],
    };
  } else if (lower === "cancel" && session.state !== "IDLE") {
    await db
      .update(whatsappSessions)
      .set({ state: "IDLE", updatedAt: new Date() })
      .where(eq(whatsappSessions.id, session.id));

    reply = {
      text: "Checkout cancelled. Your cart items are still saved.",
      buttons: [
        { id: "cart", title: "View Cart" },
        { id: "catalog", title: "Browse Catalog" },
      ],
    };
  } else if (session.state === "AWAITING_NAME" && !["catalog", "cart", "orders"].includes(lower)) {
    const newName = input.text.trim();
    await db
      .update(customers)
      .set({ name: newName, updatedAt: new Date() })
      .where(eq(customers.id, customer.id));

    if (!customer.address) {
      await db
        .update(whatsappSessions)
        .set({ state: "AWAITING_ADDRESS", updatedAt: new Date() })
        .where(eq(whatsappSessions.id, session.id));

      reply = {
        text: `Thanks, *${newName}*! Please reply with your *delivery address*:`,
        buttons: [{ id: "cancel", title: "Cancel" }],
      };
    } else {
      const summary = await buildCartSummary(cart);
      await db
        .update(whatsappSessions)
        .set({
          state: "AWAITING_CONFIRM",
          pendingAddress: customer.address,
          updatedAt: new Date(),
        })
        .where(eq(whatsappSessions.id, session.id));

      reply = {
        text:
          `🧾 *Order Summary*\n\n` +
          `${summary.lines.join("\n")}\n\n` +
          `Subtotal: ${formatMoney(summary.subtotalCents)}\n` +
          `Tax: ${formatMoney(summary.taxCents)}\n` +
          `*Total: ${formatMoney(summary.totalCents)}*\n\n` +
          `📍 Delivery Address: ${customer.address}\n\n` +
          `Tap *Confirm Order* to place this order.`,
        buttons: [
          { id: "confirm", title: "Confirm Order" },
          { id: "change_address", title: "Change Address" },
          { id: "cancel", title: "Cancel" },
        ],
      };
    }
  } else if (
    session.state === "AWAITING_ADDRESS" &&
    !["catalog", "cart", "orders"].includes(lower)
  ) {
    const address = input.text.trim();
    await db
      .update(customers)
      .set({ address, updatedAt: new Date() })
      .where(eq(customers.id, customer.id));

    const summary = await buildCartSummary(cart);
    await db
      .update(whatsappSessions)
      .set({
        state: "AWAITING_CONFIRM",
        pendingAddress: address,
        updatedAt: new Date(),
      })
      .where(eq(whatsappSessions.id, session.id));

    reply = {
      text:
        `🧾 *Order Summary*\n\n` +
        `${summary.lines.join("\n")}\n\n` +
        `Subtotal: ${formatMoney(summary.subtotalCents)}\n` +
        `Tax: ${formatMoney(summary.taxCents)}\n` +
        `*Total: ${formatMoney(summary.totalCents)}*\n\n` +
        `📍 Delivery Address: ${address}\n\n` +
        `Tap *Confirm Order* to place this order.`,
      buttons: [
        { id: "confirm", title: "Confirm Order" },
        { id: "change_address", title: "Change Address" },
        { id: "cancel", title: "Cancel" },
      ],
    };
  } else if (lower === "change_address") {
    await db
      .update(whatsappSessions)
      .set({ state: "AWAITING_ADDRESS", updatedAt: new Date() })
      .where(eq(whatsappSessions.id, session.id));
    reply = {
      text: "📍 Please enter your new *delivery address*:",
      buttons: [{ id: "cancel", title: "Cancel" }],
    };
  } else if (
    (session.state === "AWAITING_CONFIRM" && ["confirm", "yes", "ok"].includes(lower)) ||
    lower === "confirm"
  ) {
    if (!cart.length) {
      await db
        .update(whatsappSessions)
        .set({ state: "IDLE", updatedAt: new Date() })
        .where(eq(whatsappSessions.id, session.id));

      reply = {
        text: "Your cart is empty. Browse our catalog to add items first.",
        buttons: [{ id: "catalog", title: "Browse Catalog" }],
      };
    } else {
      try {
        const address = session.pendingAddress || customer.address || "";
        const created = await createOrderWithInvoice({
          customerId: customer.id,
          items: cart.map((c) => ({ productId: c.productId, quantity: c.qty })),
          shippingAddress: address,
          notes: "Placed via WhatsApp Order Bot",
          source: "WHATSAPP",
        });

        await db
          .update(whatsappSessions)
          .set({
            state: "IDLE",
            cartJson: [],
            pendingAddress: "",
            updatedAt: new Date(),
          })
          .where(eq(whatsappSessions.id, session.id));

        const itemLines = created.items
          .map(
            (i) =>
              `• ${i.productNameSnapshot} × ${i.quantity} (${formatMoney(i.lineTotalCents)})`
          )
          .join("\n");

        reply = {
          text:
            `✅ *Order Confirmed!*\n\n` +
            `Order #: *${created.order.orderNumber}*\n` +
            `Invoice #: *${created.invoice.invoiceNumber}* (UNPAID)\n\n` +
            `${itemLines}\n\n` +
            `*Total: ${formatMoney(created.order.totalCents)}*\n` +
            `📍 Shipping to: ${created.order.shippingAddress || "Not specified"}\n\n` +
            `We will notify you here as your order is confirmed and shipped!`,
          buttons: [
            { id: "orders", title: "My Orders" },
            { id: "catalog", title: "Shop More" },
          ],
          orderNumber: created.order.orderNumber,
          invoiceNumber: created.invoice.invoiceNumber,
        };
      } catch (err) {
        const message =
          err instanceof Error ? err.message : "Could not place order.";
        reply = {
          text: `⚠️ Could not complete order: ${message}`,
          buttons: [
            { id: "cart", title: "View Cart" },
            { id: "catalog", title: "Browse Catalog" },
          ],
        };
      }
    }
  } else if (["catalog", "products", "shop", "1"].includes(lower)) {
    const activeProducts = await db
      .select()
      .from(products)
      .where(eq(products.active, true))
      .orderBy(asc(products.id));

    await db
      .update(whatsappSessions)
      .set({ state: "BROWSING", updatedAt: new Date() })
      .where(eq(whatsappSessions.id, session.id));

    if (!activeProducts.length) {
      reply = { text: "No products are currently available in our catalog." };
    } else {
      const lines = activeProducts.map((p, idx) => {
        const stockLabel =
          p.stockQty > 0 ? `${p.stockQty} ${p.unit} in stock` : "Out of stock";
        return `${idx + 1}. *${p.name}*\n   SKU: \`${p.sku}\` • ${formatMoney(p.priceCents)} • ${stockLabel}`;
      });

      const firstInStock = activeProducts.find((p) => p.stockQty > 0);
      const buttons: QuickReplyButton[] = [];
      if (firstInStock) {
        buttons.push({
          id: `add ${firstInStock.sku} 1`,
          title: `+1 ${firstInStock.sku}`,
        });
      }
      buttons.push({ id: "cart", title: "View Cart" });
      buttons.push({ id: "checkout", title: "Checkout" });

      reply = {
        text:
          `📦 *Live Product Catalog*\n\n` +
          `${lines.join("\n\n")}\n\n` +
          `Reply \`add <SKU or #> <qty>\` to add to cart (e.g. \`add ${activeProducts[0].sku} 2\`).`,
        buttons,
      };
    }
  } else if (lower.startsWith("add ")) {
    const parts = rawText.split(/\s+/);
    const identifier = parts[1];
    const qty = Math.max(1, parseInt(parts[2] || "1", 10) || 1);

    const activeProducts = await db
      .select()
      .from(products)
      .where(eq(products.active, true))
      .orderBy(asc(products.id));

    let matched = activeProducts.find(
      (p) => p.sku.toLowerCase() === identifier?.toLowerCase()
    );

    if (!matched && /^\d+$/.test(identifier || "")) {
      const idx = parseInt(identifier, 10) - 1;
      matched = activeProducts[idx];
    }

    if (!matched) {
      reply = {
        text: `❌ Product \`${identifier || ""}\` not found. Type \`catalog\` to see valid SKUs and numbers.`,
        buttons: [{ id: "catalog", title: "Browse Catalog" }],
      };
    } else {
      const existingItem = cart.find((c) => c.productId === matched!.id);
      const newQty = (existingItem?.qty ?? 0) + qty;

      if (newQty > matched.stockQty) {
        reply = {
          text: `⚠️ Only *${matched.stockQty}* ${matched.unit} of *${matched.name}* available in stock.`,
          buttons: [
            { id: "catalog", title: "Browse Catalog" },
            { id: "cart", title: "View Cart" },
          ],
        };
      } else {
        if (existingItem) {
          existingItem.qty = newQty;
        } else {
          cart.push({ productId: matched.id, qty });
        }

        await db
          .update(whatsappSessions)
          .set({ cartJson: cart, updatedAt: new Date() })
          .where(eq(whatsappSessions.id, session.id));

        const summary = await buildCartSummary(cart);
        reply = {
          text:
            `🛒 Added *${qty} × ${matched.name}* to your cart!\n\n` +
            `Cart Total (incl. tax): *${formatMoney(summary.totalCents)}*\n` +
            `Add another item or tap *Checkout* when ready.`,
          buttons: [
            { id: "checkout", title: "Checkout" },
            { id: "cart", title: "View Cart" },
            { id: "catalog", title: "Add More" },
          ],
        };
      }
    }
  } else if (lower.startsWith("remove ")) {
    const identifier = rawText.split(/\s+/)[1];
    const allProducts = await db
      .select()
      .from(products)
      .where(eq(products.active, true))
      .orderBy(asc(products.id));

    let matched = allProducts.find(
      (p) => p.sku.toLowerCase() === identifier?.toLowerCase()
    );
    if (!matched && /^\d+$/.test(identifier || "")) {
      matched = allProducts[parseInt(identifier, 10) - 1];
    }

    const updatedCart = matched
      ? cart.filter((c) => c.productId !== matched!.id)
      : cart;

    await db
      .update(whatsappSessions)
      .set({ cartJson: updatedCart, updatedAt: new Date() })
      .where(eq(whatsappSessions.id, session.id));

    reply = {
      text: matched
        ? `🗑️ Removed *${matched.name}* from your cart.`
        : `Could not find \`${identifier}\` in your cart.`,
      buttons: [
        { id: "cart", title: "View Cart" },
        { id: "catalog", title: "Browse Catalog" },
      ],
    };
  } else if (lower === "clear") {
    await db
      .update(whatsappSessions)
      .set({ cartJson: [], state: "IDLE", updatedAt: new Date() })
      .where(eq(whatsappSessions.id, session.id));

    reply = {
      text: "🧹 Your cart has been cleared.",
      buttons: [{ id: "catalog", title: "Browse Catalog" }],
    };
  } else if (lower === "cart") {
    const summary = await buildCartSummary(cart);
    if (!summary.lines.length) {
      reply = {
        text: "🛒 Your cart is currently empty. Browse our catalog to start ordering!",
        buttons: [{ id: "catalog", title: "Browse Catalog" }],
      };
    } else {
      reply = {
        text:
          `🛒 *Your Cart*\n\n` +
          `${summary.lines.join("\n")}\n\n` +
          `Subtotal: ${formatMoney(summary.subtotalCents)}\n` +
          `Tax: ${formatMoney(summary.taxCents)}\n` +
          `*Total: ${formatMoney(summary.totalCents)}*`,
        buttons: [
          { id: "checkout", title: "Checkout" },
          { id: "catalog", title: "Add More" },
          { id: "clear", title: "Clear Cart" },
        ],
      };
    }
  } else if (lower === "checkout") {
    if (!cart.length) {
      reply = {
        text: "Your cart is empty! Add items from the catalog first.",
        buttons: [{ id: "catalog", title: "Browse Catalog" }],
      };
    } else if (customer.name.startsWith("WhatsApp ")) {
      await db
        .update(whatsappSessions)
        .set({ state: "AWAITING_NAME", updatedAt: new Date() })
        .where(eq(whatsappSessions.id, session.id));
      reply = {
        text: "Before we finalize your order, please reply with your *full name*:",
        buttons: [{ id: "cancel", title: "Cancel" }],
      };
    } else if (!customer.address) {
      await db
        .update(whatsappSessions)
        .set({ state: "AWAITING_ADDRESS", updatedAt: new Date() })
        .where(eq(whatsappSessions.id, session.id));
      reply = {
        text: "📍 Please reply with your *delivery address*:",
        buttons: [{ id: "cancel", title: "Cancel" }],
      };
    } else {
      const summary = await buildCartSummary(cart);
      await db
        .update(whatsappSessions)
        .set({
          state: "AWAITING_CONFIRM",
          pendingAddress: customer.address,
          updatedAt: new Date(),
        })
        .where(eq(whatsappSessions.id, session.id));

      reply = {
        text:
          `🧾 *Review & Confirm Order*\n\n` +
          `${summary.lines.join("\n")}\n\n` +
          `Subtotal: ${formatMoney(summary.subtotalCents)}\n` +
          `Tax: ${formatMoney(summary.taxCents)}\n` +
          `*Total: ${formatMoney(summary.totalCents)}*\n\n` +
          `📍 Delivery Address: ${customer.address}`,
        buttons: [
          { id: "confirm", title: "Confirm Order" },
          { id: "change_address", title: "Change Address" },
          { id: "cancel", title: "Cancel" },
        ],
      };
    }
  } else if (lower === "orders") {
    const recentOrders = await db
      .select()
      .from(orders)
      .where(eq(orders.customerId, customer.id))
      .orderBy(desc(orders.createdAt))
      .limit(5);

    if (!recentOrders.length) {
      reply = {
        text: "You haven't placed any orders yet.",
        buttons: [{ id: "catalog", title: "Browse Catalog" }],
      };
    } else {
      const lines = recentOrders.map(
        (o) =>
          `• *${o.orderNumber}* — ${o.status} — ${formatMoney(o.totalCents)}`
      );
      reply = {
        text:
          `📋 *Your Recent Orders*\n\n` +
          `${lines.join("\n")}\n\n` +
          `Type \`status ORD-XXXX\` for details.`,
        buttons: [
          { id: "catalog", title: "New Order" },
          { id: "cart", title: "View Cart" },
        ],
      };
    }
  } else if (lower.startsWith("status ")) {
    const orderNum = rawText.split(/\s+/)[1]?.toUpperCase();
    const [ord] = await db
      .select()
      .from(orders)
      .where(eq(orders.orderNumber, orderNum || ""));

    if (!ord || ord.customerId !== customer.id) {
      reply = {
        text: `Order \`${orderNum || ""}\` was not found for your account.`,
        buttons: [{ id: "orders", title: "My Orders" }],
      };
    } else {
      const [inv] = await db
        .select()
        .from(invoices)
        .where(eq(invoices.orderId, ord.id));
      reply = {
        text:
          `📦 *Order ${ord.orderNumber}*\n` +
          `Status: *${ord.status}*\n` +
          `Total: ${formatMoney(ord.totalCents)}\n` +
          `Invoice: ${inv ? `${inv.invoiceNumber} (${inv.status})` : "Pending"}\n` +
          `Address: ${ord.shippingAddress || "On file"}`,
        buttons: [
          { id: "orders", title: "All Orders" },
          { id: "catalog", title: "Browse Catalog" },
        ],
      };
    }
  } else {
    reply = {
      text:
        `I didn't quite catch that. Try one of the buttons below, or type:\n` +
        `• \`catalog\` to browse products\n` +
        `• \`add COF-001 2\` to add to cart\n` +
        `• \`help\` for all commands`,
      buttons: [
        { id: "catalog", title: "Browse Catalog" },
        { id: "cart", title: "View Cart" },
        { id: "orders", title: "My Orders" },
      ],
    };
  }

  const outbound = await sendWhatsAppMessage({
    to: phone,
    text: reply.text,
    buttons: reply.buttons,
    orderNumber: reply.orderNumber,
    invoiceNumber: reply.invoiceNumber,
    channel: input.channel,
    attemptCloudApi: input.channel === "CLOUD_API",
  });

  return { customer, outbound };
}
