/**
 * Webchat adapter — your own embeddable widget. Fundamentally different
 * from third-party platforms.
 *
 * Verify: HMAC-signed session JWT in Authorization header.
 *   - Widget calls POST /api/chatbots/{id}/webchat/connect → server signs
 *     a JWT with chatbot.webhook_secret, sets cookie OR returns it.
 *   - Widget then POSTs each message to /api/chatbots/{id}/webchat/send
 *     with `Authorization: Bearer <jwt>`.
 *   - This adapter's verifyInbound runs against the /webchat/send route's
 *     normalized payload (the route layer pre-buffers and JWT-verifies).
 * Send: response body of the /webchat/send POST (no separate send API).
 * Format: plain markdown — rendered client-side by the widget.
 * Register: no external registration. Setup = paste an iframe / script.
 */
import { DEFAULT_CONFIRM_PATTERNS, READ_ONLY_TOOL_PATTERNS } from "../defaults"
import crypto from "node:crypto"

import { formatForPlatform, maxCharsFor } from "../markdown"
import { publicSiteUrl } from "@/lib/site-url"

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

interface SessionPayload {
  chatbot_id: string
  session_id: string
  exp: number
}

function b64url(input: Buffer | string): string {
  return Buffer.from(input)
    .toString("base64")
    .replace(/=/g, "")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
}

function b64urlDecode(s: string): Buffer {
  const pad = s.length % 4
  const padded = pad ? s + "=".repeat(4 - pad) : s
  return Buffer.from(padded.replace(/-/g, "+").replace(/_/g, "/"), "base64")
}

export function signSession(chatbot_id: string, session_id: string, secret: string, ttlSeconds = 3600): string {
  const payload: SessionPayload = {
    chatbot_id,
    session_id,
    exp: Math.floor(Date.now() / 1000) + ttlSeconds,
  }
  const header = { alg: "HS256", typ: "JWT" }
  const headerB64 = b64url(JSON.stringify(header))
  const payloadB64 = b64url(JSON.stringify(payload))
  const sig = crypto
    .createHmac("sha256", secret)
    .update(`${headerB64}.${payloadB64}`)
    .digest()
  return `${headerB64}.${payloadB64}.${b64url(sig)}`
}

export function verifySession(token: string, secret: string): SessionPayload | null {
  const parts = token.split(".")
  if (parts.length !== 3) return null
  const [headerB64, payloadB64, sigB64] = parts
  const expected = crypto
    .createHmac("sha256", secret)
    .update(`${headerB64}.${payloadB64}`)
    .digest()
  const provided = b64urlDecode(sigB64!)
  if (provided.length !== expected.length) return null
  if (!crypto.timingSafeEqual(provided, expected)) return null
  let payload: SessionPayload
  try {
    payload = JSON.parse(b64urlDecode(payloadB64!).toString("utf8")) as SessionPayload
  } catch {
    return null
  }
  if (typeof payload.exp !== "number" || payload.exp < Math.floor(Date.now() / 1000)) {
    return null
  }
  return payload
}

async function verifyInbound(
  input: AdapterRequest,
  chatbot: Chatbot,
): Promise<VerifyResult> {
  const authHeader = input.req.headers.get("authorization") ?? ""
  const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7) : null
  if (!token) return { ok: false, reason: "bad_signature" }
  const payload = verifySession(token, chatbot.webhook_secret)
  if (!payload) return { ok: false, reason: "bad_signature" }
  if (payload.chatbot_id !== chatbot.id) return { ok: false, reason: "bad_signature" }
  return { ok: true }
}

interface WebchatPayload {
  text: string
}

/**
 * The sender is the session id inside the signed token, never a value from
 * the body, so one visitor cannot read or confirm another visitor's turns.
 * Callers pass the verified session id; the body only supplies the text.
 */
export function parseWebchatMessage(rawBody: string, sessionId: string): IncomingMessage | null {
  let body: Partial<WebchatPayload>
  try {
    body = JSON.parse(rawBody) as Partial<WebchatPayload>
  } catch {
    return null
  }
  if (typeof body.text !== "string" || !body.text.trim()) return null
  if (body.text.length > 4000) return null
  return {
    platform_message_id: `web-${crypto.randomUUID()}`,
    sender_id: `web:${sessionId}`,
    sender_display_name: null,
    chat_target: { type: "direct", id: sessionId },
    text: body.text,
    attachments: [],
    received_at: new Date(),
    raw_payload: body,
  }
}

async function sendOutbound(
  _chatbot: Chatbot,
  _target: ChatTarget,
  message: OutgoingMessage,
): Promise<SendResult> {
  // Webchat is synchronous — the reply is returned in the /webchat/send
  // HTTP response by the route handler. This function exists to satisfy
  // the adapter contract; the route layer skips calling it for webchat.
  return { ok: true, chars_sent: message.text.length }
}

function formatMessage(text: string): string {
  return formatForPlatform(text, "webchat")
}

function getSetupInstructions(chatbot: Chatbot) {
  return {
    steps: [
      {
        title: "Set allowed origins",
        body: "List every site that will embed the widget under *Allowed origins*, for example `https://www.example.com`. Requests from any other site are refused.",
      },
      {
        title: "Embed the widget",
        body: "Paste this snippet inside the `<head>` of any page where the widget should appear:",
        copyable: `<script src="${publicSiteUrl()}/api/chatbots/${chatbot.id}/webchat/widget.js" defer></script>`,
      },
      {
        title: "Test",
        body: "Open the page. A chat bubble appears in the bottom-right corner. Click to open, type a message and the bot answers inline. Web chat is public: keep its tools read-only.",
      },
    ],
  }
}

function parseInbound(_rawBody: string, _chatbot: Chatbot): IncomingMessage | null {
  // Web chat messages are parsed by the /webchat/send route with
  // parseWebchatMessage(), which needs the verified session id.
  return null
}

export const webchatAdapter: PlatformAdapter = {
  platform: "webchat",
  verifyInbound,
  parseInbound,
  sendOutbound,
  formatMessage,
  maxMessageChars: maxCharsFor("webchat"),
  getSetupInstructions,
}

export const webchatTemplate: PlatformTemplate = {
  platform: "webchat",
  label: "Web chat",
  icon: "💻",
  color: "#0C2340",
  description: "Embeddable chat widget for your own websites.",
  fields: [
    { key: "widget_title", label: "Widget title", type: "text", required: false, placeholder: "Chat with us" },
    { key: "accent_color", label: "Accent colour (hex)", type: "text", required: false, placeholder: "#2563eb" },
    { key: "greeting", label: "Greeting", type: "text", required: false, placeholder: "Hi! How can I help?" },
  ],
  setupInstructions:
    "Set allowed origins and paste the script snippet into the page where the widget should appear.",
  defaultPersonality: "",
  defaultAllowedTools: READ_ONLY_TOOL_PATTERNS,
  defaultRequireConfirmPatterns: DEFAULT_CONFIRM_PATTERNS,
}
