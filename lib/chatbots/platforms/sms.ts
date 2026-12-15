/**
 * SMS via Twilio. Shares signature + send logic with whatsapp.ts; the
 * differences are the `from_number` format (no `whatsapp:` prefix) and
 * the outbound format (SMS strips all markdown).
 */
import { DEFAULT_CONFIRM_PATTERNS } from "../defaults"
import { formatForPlatform, maxCharsFor } from "../markdown"
import { whatsappAdapter, whatsappTemplate } from "./whatsapp"
import type { PlatformAdapter, PlatformTemplate } from "./types"
import type { Chatbot, ChatTarget, OutgoingMessage, SendResult } from "../types"

// Reuse WhatsApp adapter's verify + parse — Twilio sends the same shape.
// Override sendOutbound to send via plain SMS (different from_number).
async function sendOutbound(
  chatbot: Chatbot,
  target: ChatTarget,
  message: OutgoingMessage,
): Promise<SendResult> {
  const sid = chatbot.auth.twilio_account_sid ?? process.env.TWILIO_ACCOUNT_SID
  const authToken = chatbot.auth.twilio_auth_token ?? process.env.TWILIO_AUTH_TOKEN
  const from = chatbot.auth.from_number ?? process.env.TWILIO_SMS_FROM
  if (!sid || !authToken || !from) {
    return { ok: false, error: "twilio credentials missing" }
  }
  const url = `https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`
  // SMS strips markdown — body is plain text.
  const plainText = formatForPlatform(message.text, "sms")
  const body = new URLSearchParams({
    To: target.id,
    From: from,
    Body: plainText,
  }).toString()
  let res: Response
  try {
    res = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        Authorization: "Basic " + Buffer.from(`${sid}:${authToken}`).toString("base64"),
      },
      body,
      signal: AbortSignal.timeout(15_000),
    })
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) }
  }
  if (!res.ok) {
    return { ok: false, error: `twilio_${res.status}: ${await res.text().catch(() => "")}` }
  }
  const j = (await res.json().catch(() => null)) as { sid?: string } | null
  return { ok: true, message_id: j?.sid, chars_sent: plainText.length }
}

export const smsAdapter: PlatformAdapter = {
  platform: "sms",
  verifyInbound: whatsappAdapter.verifyInbound,
  parseInbound: whatsappAdapter.parseInbound,
  sendOutbound,
  formatMessage: (text) => formatForPlatform(text, "sms"),
  maxMessageChars: maxCharsFor("sms"),
  getSetupInstructions: (chatbot) => ({
    steps: [
      {
        title: "Buy a Twilio phone number",
        body: "https://console.twilio.com → Phone Numbers → Buy a Number (~$1.15/mo US local).",
      },
      {
        title: "Paste credentials",
        body: "Set `twilio_account_sid`, `twilio_auth_token`, and `from_number` (your purchased number, no `whatsapp:` prefix) above.",
      },
      {
        title: "Set webhook URL in Twilio",
        body: "Click the purchased number → Messaging section → 'A MESSAGE COMES IN' webhook = the URL below.",
        copyable: chatbot.webhook_url ?? "",
      },
      {
        title: "Test",
        body: "Text the Twilio number from any phone.",
      },
    ],
  }),
}

export const smsTemplate: PlatformTemplate = {
  ...whatsappTemplate,
  platform: "sms",
  label: "SMS",
  icon: "📱",
  color: "#FFA500",
  description: "SMS via Twilio. Plain text only — no markdown.",
  setupInstructions:
    "Buy a Twilio number and set this URL as the message webhook.",
}
