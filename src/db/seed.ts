import "dotenv/config";
import { db, getPool } from "./index";
import {
  products,
  customers,
  orders,
  orderItems,
  invoices,
  whatsappMessages,
} from "./schema";
import { eq } from "drizzle-orm";

async function seed() {
  console.log("Seeding WhatsApp ERP database...");

  const sampleProducts = [
    {
      sku: "COF-001",
      name: "Arabica Espresso Beans (1kg)",
      description: "Single-origin medium-dark roast whole coffee beans.",
      category: "Beverages",
      priceCents: 2400,
      stockQty: 48,
      lowStockThreshold: 12,
      unit: "bag",
    },
    {
      sku: "TEA-002",
      name: "Ceylon Organic Green Tea (500g)",
      description: "High-grown loose leaf green tea pack.",
      category: "Beverages",
      priceCents: 1650,
      stockQty: 8,
      lowStockThreshold: 10,
      unit: "pack",
    },
    {
      sku: "OIL-003",
      name: "Cold-Pressed Virgin Coconut Oil (1L)",
      description: "Unrefined organic coconut oil in glass bottle.",
      category: "Pantry",
      priceCents: 1400,
      stockQty: 32,
      lowStockThreshold: 10,
      unit: "bottle",
    },
    {
      sku: "HON-004",
      name: "Wildflower Raw Honey (500g)",
      description: "Pure unfiltered wildflower honey jar.",
      category: "Pantry",
      priceCents: 1250,
      stockQty: 5,
      lowStockThreshold: 10,
      unit: "jar",
    },
    {
      sku: "SPC-005",
      name: "Ceylon Cinnamon Quills (250g)",
      description: "Alba grade true Ceylon cinnamon sticks.",
      category: "Spices",
      priceCents: 1800,
      stockQty: 26,
      lowStockThreshold: 8,
      unit: "box",
    },
    {
      sku: "PKG-006",
      name: "Kraft Takeaway Boxes (50-pack)",
      description: "Eco-friendly compostable food boxes.",
      category: "Packaging",
      priceCents: 2200,
      stockQty: 64,
      lowStockThreshold: 15,
      unit: "pack",
    },
  ];

  for (const p of sampleProducts) {
    await db
      .insert(products)
      .values(p)
      .onConflictDoNothing({ target: products.sku });
  }

  const sampleCustomers = [
    {
      name: "Nimal Perera",
      phone: "+94771234567",
      email: "nimal@colombocafe.lk",
      address: "42 Galle Road, Colombo 03",
      notes: "VIP wholesale cafe buyer",
    },
    {
      name: "Sarah Jenkins",
      phone: "+14155550199",
      email: "sarah@baybistro.com",
      address: "718 Market St, San Francisco, CA",
      notes: "Orders weekly on WhatsApp",
    },
    {
      name: "Aisha Fernando",
      phone: "+94719876543",
      email: "aisha@greenmarket.lk",
      address: "15 Kandy Road, Kadawatha",
      notes: "Prefers morning delivery",
    },
  ];

  for (const c of sampleCustomers) {
    await db
      .insert(customers)
      .values(c)
      .onConflictDoNothing({ target: customers.phone });
  }

  const existingOrders = await db.select().from(orders).limit(1);
  if (existingOrders.length === 0) {
    const [nimal] = await db
      .select()
      .from(customers)
      .where(eq(customers.phone, "+94771234567"));
    const [sarah] = await db
      .select()
      .from(customers)
      .where(eq(customers.phone, "+14155550199"));

    const [coffee] = await db
      .select()
      .from(products)
      .where(eq(products.sku, "COF-001"));
    const [cinnamon] = await db
      .select()
      .from(products)
      .where(eq(products.sku, "SPC-005"));
    const [tea] = await db
      .select()
      .from(products)
      .where(eq(products.sku, "TEA-002"));

    if (nimal && coffee && cinnamon) {
      const subtotal = coffee.priceCents * 3 + cinnamon.priceCents * 2;
      const tax = Math.round(subtotal * 0.08);
      const total = subtotal + tax;

      const [ord1] = await db
        .insert(orders)
        .values({
          orderNumber: "ORD-1001",
          customerId: nimal.id,
          status: "CONFIRMED",
          source: "WHATSAPP",
          subtotalCents: subtotal,
          taxCents: tax,
          totalCents: total,
          shippingAddress: nimal.address,
          notes: "Placed via WhatsApp Order Bot",
        })
        .returning();

      await db.insert(orderItems).values([
        {
          orderId: ord1.id,
          productId: coffee.id,
          skuSnapshot: coffee.sku,
          productNameSnapshot: coffee.name,
          quantity: 3,
          unitPriceCents: coffee.priceCents,
          lineTotalCents: coffee.priceCents * 3,
        },
        {
          orderId: ord1.id,
          productId: cinnamon.id,
          skuSnapshot: cinnamon.sku,
          productNameSnapshot: cinnamon.name,
          quantity: 2,
          unitPriceCents: cinnamon.priceCents,
          lineTotalCents: cinnamon.priceCents * 2,
        },
      ]);

      await db.insert(invoices).values({
        invoiceNumber: "INV-1001",
        orderId: ord1.id,
        status: "PAID",
        subtotalCents: subtotal,
        taxCents: tax,
        totalCents: total,
        dueDate: new Date(Date.now() + 7 * 86400_000),
        paidAt: new Date(),
      });

      await db.insert(whatsappMessages).values([
        {
          phone: nimal.phone,
          direction: "INBOUND",
          body: "hi",
          channel: "SIMULATOR",
        },
        {
          phone: nimal.phone,
          direction: "OUTBOUND",
          body: "Welcome back, Nimal Perera! Your order ORD-1001 is CONFIRMED. Type 'menu' to start a new order or 'orders' to track your deliveries.",
          payloadJson: {
            buttons: [
              { id: "catalog", title: "Browse Catalog" },
              { id: "cart", title: "View Cart" },
              { id: "orders", title: "My Orders" },
            ],
          },
          channel: "SIMULATOR",
        },
      ]);
    }

    if (sarah && tea) {
      const subtotal = tea.priceCents * 4;
      const tax = Math.round(subtotal * 0.08);
      const total = subtotal + tax;

      const [ord2] = await db
        .insert(orders)
        .values({
          orderNumber: "ORD-1002",
          customerId: sarah.id,
          status: "PENDING",
          source: "WHATSAPP",
          subtotalCents: subtotal,
          taxCents: tax,
          totalCents: total,
          shippingAddress: sarah.address,
          notes: "Awaiting dispatch confirmation",
        })
        .returning();

      await db.insert(orderItems).values([
        {
          orderId: ord2.id,
          productId: tea.id,
          skuSnapshot: tea.sku,
          productNameSnapshot: tea.name,
          quantity: 4,
          unitPriceCents: tea.priceCents,
          lineTotalCents: tea.priceCents * 4,
        },
      ]);

      await db.insert(invoices).values({
        invoiceNumber: "INV-1002",
        orderId: ord2.id,
        status: "UNPAID",
        subtotalCents: subtotal,
        taxCents: tax,
        totalCents: total,
        dueDate: new Date(Date.now() + 14 * 86400_000),
      });
    }
  }

  console.log("Seed complete.");
  await getPool().end();
}

seed().catch((err) => {
  console.error("Seed failed:", err);
  process.exit(1);
});
