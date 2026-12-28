import { NextRequest, NextResponse } from "next/server";
import { verifyMetaWebhookSignature } from "@/lib/whatsapp/cloud-api";
import { processInboundWhatsAppMessage } from "@/lib/whatsapp/bot-engine";

/**
 * Official Meta WhatsApp Cloud API Webhook Verification
 * Configure in Meta Developers -> WhatsApp -> Configuration -> Webhook URL:
 *   https://<your-domain>/api/whatsapp/webhook
 */
export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const mode = searchParams.get("hub.mode");
  const token = searchParams.get("hub.verify_token");
  const challenge = searchParams.get("hub.challenge");

  const expectedToken =
    process.env.WHATSAPP_VERIFY_TOKEN || "whatsapp_erp_verify_token_123";

  if (mode === "subscribe" && token === expectedToken && challenge) {
    return new NextResponse(challenge, { status: 200 });
  }

  return NextResponse.json(
    { error: "Webhook verification failed" },
    { status: 403 }
  );
}

interface MetaWebhookPayload {
  entry?: Array<{
    changes?: Array<{
      value?: {
        contacts?: Array<{ profile?: { name?: string }; wa_id?: string }>;
        messages?: Array<{
          id?: string;
          from?: string;
          type?: string;
          text?: { body?: string };
          interactive?: {
            type?: string;
            button_reply?: { id?: string; title?: string };
            list_reply?: { id?: string; title?: string };
          };
        }>;
      };
    }>;
  }>;
}

/**
 * Receives live WhatsApp messages from Meta Cloud API
 */
export async function POST(req: NextRequest) {
  const rawBody = await req.text();
  const signature = req.headers.get("x-hub-signature-256");

  if (!verifyMetaWebhookSignature(rawBody, signature)) {
    return NextResponse.json({ error: "Invalid signature" }, { status: 401 });
  }

  let payload: MetaWebhookPayload;
  try {
    payload = JSON.parse(rawBody) as MetaWebhookPayload;
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  for (const entry of payload.entry ?? []) {
    for (const change of entry.changes ?? []) {
      const value = change.value;
      const contacts = value?.contacts ?? [];
      const messages = value?.messages ?? [];

      for (const msg of messages) {
        if (!msg.from) continue;

        const contact = contacts.find((c) => c.wa_id === msg.from);
        const profileName = contact?.profile?.name;

        let text = "";
        let buttonId: string | undefined;

        if (msg.type === "text" && msg.text?.body) {
          text = msg.text.body;
        } else if (msg.type === "interactive") {
          const btn =
            msg.interactive?.button_reply || msg.interactive?.list_reply;
          if (btn) {
            buttonId = btn.id;
            text = btn.title || btn.id || "";
          }
        } else {
          text = "menu";
        }

        await processInboundWhatsAppMessage({
          phone: msg.from,
          text,
          buttonId,
          profileName,
          channel: "CLOUD_API",
          providerMessageId: msg.id,
        });
      }
    }
  }

  return NextResponse.json({ status: "ok" });
}
