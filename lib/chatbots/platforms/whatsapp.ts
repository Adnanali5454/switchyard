/**
 * WhatsApp via Twilio.
 *
 * Verify: X-Twilio-Signature (HMAC-SHA1 over URL + sorted form params).
 * Parse: form-encoded body. `From`, `Body`, `MessageSid`.
 * Send: POST https://api.twilio.com/2010-04-01/Accounts/{sid}/Messages.json
 *   with HTTP Basic Auth + form body.
 * Register: manual in Twilio console.
 */
import { DEFAULT_CONFIRM_PATTERNS } from "../defaults"
import crypto from "node:crypto"

import { formatForPlatform, maxCharsFor } from "../markdown"
import type {
  AdapterRequest,
  PlatformAdapter,
  PlatformTemplate,
} from "./types"
import type {
  Chatbot,
  ChatTarget,
  IncomingMessage,
  OutgoingMessage,
  SendResult,
  VerifyResult,
} from "../types"

function parseFormBody(raw: string): Record<string, string> {
  const out: Record<string, string> = {}
  for (const pair of raw.split("&")) {
    const eq = pair.indexOf("=")
    if (eq === -1) continue
    const k = decodeURIComponent(pair.slice(0, eq).replace(/\+/g, " "))
    const v = decodeURIComponent(pair.slice(eq + 1).replace(/\+/g, " "))
    out[k] = v
  }
  return out
}

function twilioBaseUrl(chatbot: Chatbot): string {
  // The signature MUST match the URL Twilio called. We expect callers
  // to set webhook_url at create time; that's the canonical value.
  return chatbot.webhook_url ?? ""
}

async function verifyInbound(
  input: AdapterRequest,
  chatbot: Chatbot,
): Promise<VerifyResult> {
  const authToken = chatbot.auth.twilio_auth_token ?? process.env.TWILIO_AUTH_TOKEN
  if (!authToken) return { ok: false, reason: "bad_secret" }
  const signature = input.req.headers.get("x-twilio-signature")
  if (!signature) return { ok: false, reason: "bad_signature" }
  const params = parseFormBody(input.rawBody)
  const sortedKeys = Object.keys(params).sort()
  const concat =
    twilioBaseUrl(chatbot) + sortedKeys.map((k) => k + params[k]).join("")
  const expected = crypto
    .createHmac("sha1", authToken)
    .update(concat)
    .digest("base64")
  const a = Buffer.from(signature)
  const b = Buffer.from(expected)
  if (a.length !== b.length) return { ok: false, reason: "bad_signature" }
  if (!crypto.timingSafeEqual(a, b)) return { ok: false, reason: "bad_signature" }
  return { ok: true }
}

function parseInbound(rawBody: string, _chatbot: Chatbot): IncomingMessage | null {
  const params = parseFormBody(rawBody)
  const from = params.From
  const body = params.Body
  const sid = params.MessageSid
  if (!from || !body || !body.trim()) return null
  return {
    platform_message_id: sid ?? `wa-${Date.now()}`,
    sender_id: from, // includes "whatsapp:+1..." prefix; keeps platforms distinct
    sender_display_name: params.ProfileName ?? null,
    chat_target: { type: "direct", id: from },
    text: body,
    attachments: [],
    received_at: new Date(),
    raw_payload: params,
  }
}

async function sendOutbound(
  chatbot: Chatbot,
  target: ChatTarget,
  message: OutgoingMessage,
): Promise<SendResult> {
  const sid = chatbot.auth.twilio_account_sid ?? process.env.TWILIO_ACCOUNT_SID
  const authToken = chatbot.auth.twilio_auth_token ?? process.env.TWILIO_AUTH_TOKEN
  const from = chatbot.auth.from_number ?? process.env.TWILIO_WHATSAPP_FROM
  if (!sid || !authToken || !from) {
    return { ok: false, error: "twilio credentials missing" }
  }
  const url = `https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`
  const body = new URLSearchParams({
    To: target.id,
    From: from,
    Body: message.text,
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
  return { ok: true, message_id: j?.sid, chars_sent: message.text.length }
}

function formatMessage(text: string): string {
  return formatForPlatform(text, "whatsapp")
}

function getSetupInstructions(chatbot: Chatbot) {
  return {
    steps: [
      {
        title: "Get Twilio credentials",
        body: "Go to https://console.twilio.com. Copy *Account SID* and *Auth Token* from the homepage. Paste above.",
      },
      {
        title: "Activate WhatsApp Sandbox",
        body: "Twilio console → search 'Try WhatsApp Sandbox' → activate. Note the sandbox number and join code. Text 'join <code>' to the sandbox number from your phone to allowlist yourself.",
      },
      {
        title: "Set 'From' number",
        body: "Paste the sandbox number above as `from_number` (format: `whatsapp:+14155238886`). For production, use your verified WhatsApp Business number.",
      },
      {
        title: "Set webhook URL in Twilio",
        body: "In WhatsApp Sandbox settings, set the 'WHEN A MESSAGE COMES IN' webhook to the URL below.",
        copyable: chatbot.webhook_url ?? "",
      },
      {
        title: "Test",
        body: "Text the Twilio sandbox number from your phone — the bot should respond.",
      },
    ],
  }
}

export const whatsappAdapter: PlatformAdapter = {
  platform: "whatsapp",
  verifyInbound,
  parseInbound,
  sendOutbound,
  formatMessage,
  maxMessageChars: maxCharsFor("whatsapp"),
  getSetupInstructions,
}

export const whatsappTemplate: PlatformTemplate = {
  platform: "whatsapp",
  label: "WhatsApp",
  icon: "💚",
  color: "#25D366",
  description: "WhatsApp via Twilio (sandbox or production number).",
  fields: [
    { key: "twilio_account_sid", label: "Twilio Account SID", type: "password", required: false, helpText: "Leave blank to use TWILIO_ACCOUNT_SID env" },
    { key: "twilio_auth_token", label: "Twilio Auth Token", type: "password", required: false, helpText: "Leave blank to use TWILIO_AUTH_TOKEN env" },
    { key: "from_number", label: "From Number", type: "text", required: true, placeholder: "whatsapp:+14155238886" },
  ],
  setupInstructions:
    "Activate the Twilio WhatsApp Sandbox or buy a production WhatsApp number. Set the webhook URL in Twilio console.",
  defaultPersonality: "",
  defaultAllowedTools: ["*"],
  defaultRequireConfirmPatterns: DEFAULT_CONFIRM_PATTERNS,
}
