import crypto from "crypto";
import { db } from "@/db";
import {
  whatsappMessages,
  type MessagePayload,
  type QuickReplyButton,
} from "@/db/schema";

export function isCloudApiConfigured(): boolean {
  return Boolean(
    process.env.WHATSAPP_ACCESS_TOKEN && process.env.WHATSAPP_PHONE_NUMBER_ID
  );
}

export function verifyMetaWebhookSignature(
  rawBody: string,
  signatureHeader: string | null
): boolean {
  const appSecret = process.env.WHATSAPP_APP_SECRET;
  if (!appSecret) {
    // Allow when app secret is not set (dev/sandbox mode)
    return true;
  }
  if (!signatureHeader || !signatureHeader.startsWith("sha256=")) {
    return false;
  }
  const expected =
    "sha256=" +
    crypto.createHmac("sha256", appSecret).update(rawBody).digest("hex");

  const a = Buffer.from(signatureHeader);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export interface SendWhatsAppOptions {
  to: string;
  text: string;
  buttons?: QuickReplyButton[];
  orderNumber?: string;
  invoiceNumber?: string;
  senderRole?: "BOT" | "AGENT" | "CAMPAIGN" | "SYSTEM";
  campaignId?: number;
  trackingUrl?: string;
  channel: "CLOUD_API" | "SIMULATOR";
  attemptCloudApi?: boolean;
}

export async function sendWhatsAppMessage(options: SendWhatsAppOptions) {
  const {
    to,
    text,
    buttons,
    orderNumber,
    invoiceNumber,
    senderRole,
    campaignId,
    trackingUrl,
    channel,
    attemptCloudApi = channel === "CLOUD_API",
  } = options;

  let providerMessageId: string | null = null;
  let actualChannel: "CLOUD_API" | "SIMULATOR" = channel;

  if (attemptCloudApi && isCloudApiConfigured()) {
    const token = process.env.WHATSAPP_ACCESS_TOKEN!;
    const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID!;
    const apiVersion = process.env.WHATSAPP_API_VERSION || "v21.0";
    const cleanPhone = to.replace(/[^\d]/g, "");

    const useInteractive = buttons && buttons.length > 0 && buttons.length <= 3;

    const bodyPayload = useInteractive
      ? {
          messaging_product: "whatsapp",
          recipient_type: "individual",
          to: cleanPhone,
          type: "interactive",
          interactive: {
            type: "button",
            body: { text },
            action: {
              buttons: buttons.slice(0, 3).map((b) => ({
                type: "reply",
                reply: {
                  id: b.id,
                  title: b.title.slice(0, 20),
                },
              })),
            },
          },
        }
      : {
          messaging_product: "whatsapp",
          recipient_type: "individual",
          to: cleanPhone,
          type: "text",
          text: { preview_url: false, body: text },
        };

    try {
      const res = await fetch(
        `https://graph.facebook.com/${apiVersion}/${phoneNumberId}/messages`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify(bodyPayload),
        }
      );

      if (res.ok) {
        const data = (await res.json()) as {
          messages?: Array<{ id?: string }>;
        };
        providerMessageId = data.messages?.[0]?.id ?? null;
        actualChannel = "CLOUD_API";
      } else {
        const errText = await res.text();
        console.error("Meta WhatsApp Cloud API error:", res.status, errText);
      }
    } catch (err) {
      console.error("Failed to call Meta WhatsApp Cloud API:", err);
    }
  }

  const payloadJson: MessagePayload | null =
    buttons?.length ||
    orderNumber ||
    invoiceNumber ||
    senderRole ||
    campaignId ||
    trackingUrl
      ? {
          ...(buttons?.length ? { buttons } : {}),
          ...(orderNumber ? { orderNumber } : {}),
          ...(invoiceNumber ? { invoiceNumber } : {}),
          ...(senderRole ? { senderRole } : {}),
          ...(campaignId ? { campaignId } : {}),
          ...(trackingUrl ? { trackingUrl } : {}),
        }
      : null;

  const [saved] = await db
    .insert(whatsappMessages)
    .values({
      phone: to,
      direction: "OUTBOUND",
      body: text,
      payloadJson,
      providerMessageId,
      channel: actualChannel,
    })
    .returning();

  return saved;
}
