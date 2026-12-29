import type { Product } from "@/db/schema";

export interface ParsedOrderItem {
  productId: number;
  qty: number;
  matchedBy: string;
}

export interface NlpOrderResult {
  items: ParsedOrderItem[];
  useUsualAddress: boolean;
  extractedAddress: string | null;
  wantsCheckout: boolean;
  wantsHumanAgent: boolean;
  engine: "LLM" | "HEURISTIC";
}

const WORD_NUMBERS: Record<string, number> = {
  a: 1,
  an: 1,
  one: 1,
  two: 2,
  couple: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  eleven: 11,
  twelve: 12,
  dozen: 12,
  fifteen: 15,
  twenty: 20,
};

const STOP_WORDS = new Set([
  "send",
  "me",
  "please",
  "pls",
  "order",
  "want",
  "need",
  "buy",
  "get",
  "add",
  "can",
  "i",
  "have",
  "like",
  "would",
  "some",
  "of",
  "the",
  "to",
  "my",
  "usual",
  "saved",
  "same",
  "address",
  "deliver",
  "delivery",
  "ship",
  "shipping",
  "box",
  "boxes",
  "pack",
  "packs",
  "packet",
  "packets",
  "bag",
  "bags",
  "bottle",
  "bottles",
  "unit",
  "units",
  "piece",
  "pieces",
  "pcs",
  "pc",
  "set",
  "sets",
  "kit",
  "kits",
  "item",
  "items",
  "with",
  "for",
  "at",
  "and",
]);

function singularize(word: string): string {
  if (word.endsWith("ies") && word.length > 4) return word.slice(0, -3) + "y";
  if (word.endsWith("es") && word.length > 4) return word.slice(0, -2);
  if (word.endsWith("s") && word.length > 3) return word.slice(0, -1);
  return word;
}

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, " ")
    .split(/\s+/)
    .filter(Boolean);
}

export function detectHumanHandoverIntent(text: string): boolean {
  const lower = text.toLowerCase();
  const patterns = [
    /\b(human|agent|representative|staff|support|person|operator|manager)\b/,
    /\b(talk|speak|chat|connect)\s+(to|with)\s+(a\s+)?(human|agent|someone|person|staff|support)\b/,
    /\blive\s+(chat|agent|support|help)\b/,
  ];
  return patterns.some((re) => re.test(lower));
}

async function tryLlmParse(
  text: string,
  activeProducts: Product[]
): Promise<NlpOrderResult | null> {
  const openaiKey = process.env.OPENAI_API_KEY;
  const geminiKey = process.env.GEMINI_API_KEY;
  if (!openaiKey && !geminiKey) return null;

  const catalogContext = activeProducts
    .map(
      (p) =>
        `ID:${p.id} | SKU:${p.sku} | Name:${p.name} | Category:${p.category} | Unit:${p.unit} | Stock:${p.stockQty}`
    )
    .join("\n");

  const systemPrompt = `You are an order-parsing engine for an ERP WhatsApp bot.
Given a customer message and the active product catalog, extract the products and quantities they want to order, whether they want to use their usual/saved address, any explicit delivery address, whether they want to proceed straight to checkout, and whether they are asking for a human agent.
Return ONLY valid JSON with shape:
{"items":[{"productId":number,"qty":number}],"useUsualAddress":boolean,"extractedAddress":string|null,"wantsCheckout":boolean,"wantsHumanAgent":boolean}
Only include productId values that exist in the catalog. If no products match, return items:[].`;

  const userPrompt = `Catalog:\n${catalogContext}\n\nCustomer message: "${text}"`;

  try {
    let rawJson = "";

    if (openaiKey) {
      const res = await fetch("https://api.openai.com/v1/chat/completions", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${openaiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model: process.env.OPENAI_MODEL || "gpt-4o-mini",
          temperature: 0,
          response_format: { type: "json_object" },
          messages: [
            { role: "system", content: systemPrompt },
            { role: "user", content: userPrompt },
          ],
        }),
      });
      if (!res.ok) return null;
      const data = (await res.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      rawJson = data.choices?.[0]?.message?.content ?? "";
    } else if (geminiKey) {
      const model = process.env.GEMINI_MODEL || "gemini-2.0-flash";
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${geminiKey}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            contents: [
              {
                role: "user",
                parts: [{ text: `${systemPrompt}\n\n${userPrompt}` }],
              },
            ],
            generationConfig: {
              temperature: 0,
              responseMimeType: "application/json",
            },
          }),
        }
      );
      if (!res.ok) return null;
      const data = (await res.json()) as {
        candidates?: Array<{
          content?: { parts?: Array<{ text?: string }> };
        }>;
      };
      rawJson = data.candidates?.[0]?.content?.parts?.[0]?.text ?? "";
    }

    if (!rawJson) return null;
    const parsed = JSON.parse(rawJson) as {
      items?: Array<{ productId: number; qty: number }>;
      useUsualAddress?: boolean;
      extractedAddress?: string | null;
      wantsCheckout?: boolean;
      wantsHumanAgent?: boolean;
    };

    const validIds = new Set(activeProducts.map((p) => p.id));
    const items: ParsedOrderItem[] = (parsed.items ?? [])
      .filter((i) => validIds.has(Number(i.productId)) && Number(i.qty) > 0)
      .map((i) => ({
        productId: Number(i.productId),
        qty: Math.min(999, Math.max(1, Math.round(Number(i.qty)))),
        matchedBy: "AI",
      }));

    return {
      items,
      useUsualAddress: Boolean(parsed.useUsualAddress),
      extractedAddress: parsed.extractedAddress?.trim() || null,
      wantsCheckout: Boolean(parsed.wantsCheckout),
      wantsHumanAgent: Boolean(parsed.wantsHumanAgent),
      engine: "LLM",
    };
  } catch (err) {
    console.error("LLM NLP order parse fallback:", err);
    return null;
  }
}

function heuristicParse(
  text: string,
  activeProducts: Product[]
): NlpOrderResult {
  const lower = text.toLowerCase();
  const wantsHumanAgent = detectHumanHandoverIntent(text);

  const useUsualAddress =
    /\b(usual|saved|same|default|regular|my)\s+(delivery\s+)?address\b/i.test(
      text
    );

  let extractedAddress: string | null = null;
  let itemText = text;

  if (useUsualAddress) {
    itemText = text.replace(
      /\b(to|at)\s+(my\s+)?(usual|saved|same|default|regular)\s+(delivery\s+)?address\b.*$/i,
      ""
    );
  } else {
    const addrMatch = text.match(
      /\b(?:deliver|ship|send)\s+(?:it\s+|them\s+)?to\s+(.+)$/i
    );
    const toAddrMatch = text.match(/\bto\s+address[:\s]+(.+)$/i);
    const matchedAddr = addrMatch?.[1] || toAddrMatch?.[1];
    if (matchedAddr && matchedAddr.trim().length >= 5) {
      extractedAddress = matchedAddr.trim().replace(/[.!?]+$/, "");
      itemText = text.slice(0, text.indexOf(matchedAddr)).trim();
    }
  }

  const wantsCheckout =
    useUsualAddress ||
    Boolean(extractedAddress) ||
    /\b(checkout|place\s+order|deliver|ship|send\s+me)\b/i.test(lower);

  // Split into clauses by comma, "and", "&", "+", "plus"
  const clauses = itemText
    .split(/,|\band\b|\bplus\b|&|\+/i)
    .map((c) => c.trim())
    .filter(Boolean);

  const matchedMap = new Map<number, ParsedOrderItem>();

  for (const clause of clauses) {
    const rawTokens = tokenize(clause);
    if (!rawTokens.length) continue;

    // Extract quantity from clause (e.g., "3", "3x", "x3", "three")
    let qty = 1;
    const queryTokens: string[] = [];

    for (const tok of rawTokens) {
      const numMatch = tok.match(/^x?(\d+)x?$/);
      if (numMatch) {
        qty = Math.min(999, Math.max(1, parseInt(numMatch[1], 10)));
        continue;
      }
      if (WORD_NUMBERS[tok] !== undefined) {
        qty = WORD_NUMBERS[tok];
        continue;
      }
      if (!STOP_WORDS.has(tok)) {
        queryTokens.push(tok);
      }
    }

    if (!queryTokens.length) continue;

    // Score each active product
    let bestProduct: Product | null = null;
    let bestScore = 0;

    for (const product of activeProducts) {
      const skuLower = product.sku.toLowerCase();
      const nameTokens = tokenize(product.name).map(singularize);
      const catTokens = tokenize(product.category).map(singularize);
      const descTokens = tokenize(product.description).map(singularize);

      let score = 0;
      for (const qt of queryTokens) {
        const qSing = singularize(qt);
        if (qt === skuLower) {
          score += 100;
        } else if (nameTokens.includes(qSing)) {
          score += 25;
        } else if (
          nameTokens.some(
            (nt) =>
              nt.length >= 3 &&
              qSing.length >= 3 &&
              (nt.includes(qSing) || qSing.includes(nt))
          )
        ) {
          score += 14;
        } else if (catTokens.includes(qSing)) {
          score += 10;
        } else if (descTokens.includes(qSing)) {
          score += 5;
        }
      }

      // Bonus if multiple query tokens match the product name
      if (score > bestScore) {
        bestScore = score;
        bestProduct = product;
      }
    }

    if (bestProduct && bestScore >= 14) {
      const existing = matchedMap.get(bestProduct.id);
      if (existing) {
        existing.qty += qty;
      } else {
        matchedMap.set(bestProduct.id, {
          productId: bestProduct.id,
          qty,
          matchedBy: bestProduct.name,
        });
      }
    }
  }

  return {
    items: Array.from(matchedMap.values()),
    useUsualAddress,
    extractedAddress,
    wantsCheckout,
    wantsHumanAgent,
    engine: "HEURISTIC",
  };
}

export async function parseNaturalLanguageOrder(
  text: string,
  activeProducts: Product[]
): Promise<NlpOrderResult> {
  if (detectHumanHandoverIntent(text)) {
    return {
      items: [],
      useUsualAddress: false,
      extractedAddress: null,
      wantsCheckout: false,
      wantsHumanAgent: true,
      engine: "HEURISTIC",
    };
  }

  const llmResult = await tryLlmParse(text, activeProducts);
  if (llmResult) return llmResult;

  return heuristicParse(text, activeProducts);
}
