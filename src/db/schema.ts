import {
  pgTable,
  serial,
  text,
  integer,
  boolean,
  timestamp,
  jsonb,
  pgEnum,
  index,
} from "drizzle-orm/pg-core";

export const orderStatusEnum = pgEnum("order_status", [
  "PENDING",
  "CONFIRMED",
  "PROCESSING",
  "SHIPPED",
  "DELIVERED",
  "CANCELLED",
]);

export const orderSourceEnum = pgEnum("order_source", [
  "WHATSAPP",
  "ERP_MANUAL",
]);

export const invoiceStatusEnum = pgEnum("invoice_status", [
  "UNPAID",
  "PAID",
  "VOID",
]);

export const botStateEnum = pgEnum("bot_state", [
  "IDLE",
  "BROWSING",
  "AWAITING_NAME",
  "AWAITING_ADDRESS",
  "AWAITING_CONFIRM",
]);

export const messageDirectionEnum = pgEnum("message_direction", [
  "INBOUND",
  "OUTBOUND",
]);

export const messageChannelEnum = pgEnum("message_channel", [
  "CLOUD_API",
  "SIMULATOR",
]);

export const products = pgTable(
  "products",
  {
    id: serial("id").primaryKey(),
    sku: text("sku").notNull().unique(),
    name: text("name").notNull(),
    description: text("description").notNull().default(""),
    category: text("category").notNull().default("General"),
    priceCents: integer("price_cents").notNull(),
    stockQty: integer("stock_qty").notNull().default(0),
    lowStockThreshold: integer("low_stock_threshold").notNull().default(10),
    unit: text("unit").notNull().default("pcs"),
    active: boolean("active").notNull().default(true),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (table) => [index("products_category_idx").on(table.category)]
);

export const customers = pgTable(
  "customers",
  {
    id: serial("id").primaryKey(),
    name: text("name").notNull(),
    phone: text("phone").notNull().unique(),
    email: text("email").notNull().default(""),
    address: text("address").notNull().default(""),
    notes: text("notes").notNull().default(""),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (table) => [index("customers_phone_idx").on(table.phone)]
);

export const orders = pgTable(
  "orders",
  {
    id: serial("id").primaryKey(),
    orderNumber: text("order_number").notNull().unique(),
    customerId: integer("customer_id")
      .notNull()
      .references(() => customers.id, { onDelete: "restrict" }),
    status: orderStatusEnum("status").notNull().default("PENDING"),
    source: orderSourceEnum("source").notNull().default("ERP_MANUAL"),
    subtotalCents: integer("subtotal_cents").notNull().default(0),
    taxCents: integer("tax_cents").notNull().default(0),
    totalCents: integer("total_cents").notNull().default(0),
    shippingAddress: text("shipping_address").notNull().default(""),
    trackingNumber: text("tracking_number").notNull().default(""),
    trackingUrl: text("tracking_url").notNull().default(""),
    notes: text("notes").notNull().default(""),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (table) => [
    index("orders_customer_idx").on(table.customerId),
    index("orders_status_idx").on(table.status),
  ]
);

export const orderItems = pgTable(
  "order_items",
  {
    id: serial("id").primaryKey(),
    orderId: integer("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "cascade" }),
    productId: integer("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "restrict" }),
    skuSnapshot: text("sku_snapshot").notNull(),
    productNameSnapshot: text("product_name_snapshot").notNull(),
    quantity: integer("quantity").notNull(),
    unitPriceCents: integer("unit_price_cents").notNull(),
    lineTotalCents: integer("line_total_cents").notNull(),
  },
  (table) => [index("order_items_order_idx").on(table.orderId)]
);

export const invoices = pgTable(
  "invoices",
  {
    id: serial("id").primaryKey(),
    invoiceNumber: text("invoice_number").notNull().unique(),
    orderId: integer("order_id")
      .notNull()
      .unique()
      .references(() => orders.id, { onDelete: "cascade" }),
    status: invoiceStatusEnum("status").notNull().default("UNPAID"),
    subtotalCents: integer("subtotal_cents").notNull().default(0),
    taxCents: integer("tax_cents").notNull().default(0),
    totalCents: integer("total_cents").notNull().default(0),
    dueDate: timestamp("due_date").notNull(),
    paidAt: timestamp("paid_at"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (table) => [index("invoices_status_idx").on(table.status)]
);

export interface CartItem {
  productId: number;
  qty: number;
}

export interface QuickReplyButton {
  id: string;
  title: string;
}

export interface MessagePayload {
  buttons?: QuickReplyButton[];
  orderNumber?: string;
  invoiceNumber?: string;
  senderRole?: "BOT" | "AGENT" | "CAMPAIGN" | "SYSTEM";
  campaignId?: number;
  trackingUrl?: string;
}

export const whatsappSessions = pgTable(
  "whatsapp_sessions",
  {
    id: serial("id").primaryKey(),
    phone: text("phone").notNull().unique(),
    customerId: integer("customer_id").references(() => customers.id, {
      onDelete: "set null",
    }),
    state: botStateEnum("state").notNull().default("IDLE"),
    cartJson: jsonb("cart_json").$type<CartItem[]>().notNull().default([]),
    pendingAddress: text("pending_address").notNull().default(""),
    botPaused: boolean("bot_paused").notNull().default(false),
    pausedBy: text("paused_by").notNull().default(""),
    handoverReason: text("handover_reason").notNull().default(""),
    lastReminderAt: timestamp("last_reminder_at"),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (table) => [
    index("wa_sessions_phone_idx").on(table.phone),
    index("wa_sessions_paused_idx").on(table.botPaused),
    index("wa_sessions_updated_idx").on(table.updatedAt),
  ]
);

export const whatsappCampaigns = pgTable(
  "whatsapp_campaigns",
  {
    id: serial("id").primaryKey(),
    name: text("name").notNull(),
    segment: text("segment").notNull(),
    messageTemplate: text("message_template").notNull(),
    recipientCount: integer("recipient_count").notNull().default(0),
    sentCount: integer("sent_count").notNull().default(0),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (table) => [index("wa_campaigns_created_idx").on(table.createdAt)]
);

export const whatsappMessages = pgTable(
  "whatsapp_messages",
  {
    id: serial("id").primaryKey(),
    phone: text("phone").notNull(),
    direction: messageDirectionEnum("direction").notNull(),
    body: text("body").notNull(),
    payloadJson: jsonb("payload_json").$type<MessagePayload | null>(),
    providerMessageId: text("provider_message_id"),
    channel: messageChannelEnum("channel").notNull().default("SIMULATOR"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (table) => [index("wa_messages_phone_idx").on(table.phone)]
);

export type Product = typeof products.$inferSelect;
export type Customer = typeof customers.$inferSelect;
export type Order = typeof orders.$inferSelect;
export type OrderItem = typeof orderItems.$inferSelect;
export type Invoice = typeof invoices.$inferSelect;
export type WhatsappSession = typeof whatsappSessions.$inferSelect;
export type WhatsappMessage = typeof whatsappMessages.$inferSelect;
export type WhatsappCampaign = typeof whatsappCampaigns.$inferSelect;
