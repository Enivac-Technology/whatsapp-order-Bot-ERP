import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { products } from "@/db/schema";
import { asc } from "drizzle-orm";
import { z } from "zod";

const createProductSchema = z.object({
  sku: z.string().min(2).max(40),
  name: z.string().min(2).max(160),
  description: z.string().optional().default(""),
  category: z.string().optional().default("General"),
  priceCents: z.number().int().min(0),
  stockQty: z.number().int().min(0).default(0),
  lowStockThreshold: z.number().int().min(0).default(10),
  unit: z.string().min(1).max(20).default("pcs"),
  active: z.boolean().optional().default(true),
});

export async function GET() {
  try {
    const rows = await db
      .select()
      .from(products)
      .orderBy(asc(products.id));
    return NextResponse.json({ products: rows });
  } catch (err) {
    console.error("GET /api/products error:", err);
    return NextResponse.json(
      { error: "Failed to fetch products" },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = createProductSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid product payload" },
        { status: 400 }
      );
    }

    const [created] = await db
      .insert(products)
      .values({
        ...parsed.data,
        sku: parsed.data.sku.trim().toUpperCase(),
      })
      .returning();

    return NextResponse.json({ product: created }, { status: 201 });
  } catch (err) {
    console.error("POST /api/products error:", err);
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Failed to create product (SKU may already exist)",
      },
      { status: 400 }
    );
  }
}
