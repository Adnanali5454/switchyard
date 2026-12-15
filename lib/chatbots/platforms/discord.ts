/**
 * Discord adapter — slash commands via Interactions Endpoint URL.
 *
 * Verify: X-Signature-Ed25519 + X-Signature-Timestamp using Node's
 *   built-in crypto.verify('ed25519', ...). No external dep.
 * Parse: Interaction objects (type=1 PING, type=2 APPLICATION_COMMAND,
 *   type=3 MESSAGE_COMPONENT). Type=1 must be answered with type=1
 *   pong (handled at the route layer for verification).
 * Send: respond synchronously via interaction-response webhook
 *   `/interactions/{id}/{token}/callback` (type=4 ChannelMessageWithSource).
 * Register: cannot programmatically set the Interactions Endpoint URL —
 *   manual in Discord dev portal. CAN register slash commands.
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

interface DiscordInteraction {
  id: string
  application_id: string
  type: number
  data?: {
    name?: string
    options?: Array<{ name: string; value: string | number | boolean }>
  }
  member?: { user: { id: string; username: string } }
  user?: { id: string; username: string }
  channel_id?: string
  guild_id?: string
  token: string
}

function hexToBuffer(hex: string): Buffer {
  if (!hex || hex.length % 2 !== 0) return Buffer.alloc(0)
  return Buffer.from(hex, "hex")
}

async function verifyInbound(
  input: AdapterRequest,
  chatbot: Chatbot,
): Promise<VerifyResult> {
  const publicKey = chatbot.auth.public_key
  if (!publicKey) return { ok: false, reason: "bad_secret" }
  const signature = input.req.headers.get("x-signature-ed25519")
  const timestamp = input.req.headers.get("x-signature-timestamp")
  if (!signature || !timestamp) return { ok: false, reason: "bad_signature" }
  const message = Buffer.from(timestamp + input.rawBody, "utf8")
  const sigBuf = hexToBuffer(signature)
  const keyBuf = hexToBuffer(publicKey)
  if (sigBuf.length !== 64 || keyBuf.length !== 32) {
    return { ok: false, reason: "bad_signature" }
  }
  try {
    const keyObject = crypto.createPublicKey({
      key: Buffer.concat([
        Buffer.from("302a300506032b6570032100", "hex"), // DER prefix for Ed25519 pubkey
        keyBuf,
      ]),
      format: "der",
      type: "spki",
    })
    const valid = crypto.verify(null, message, keyObject, sigBuf)
    if (!valid) return { ok: false, reason: "bad_signature" }
    return { ok: true }
  } catch {
    return { ok: false, reason: "bad_signature" }
  }
}

function parseInbound(rawBody: string, _chatbot: Chatbot): IncomingMessage | null {
  let body: DiscordInteraction
  try {
    body = JSON.parse(rawBody) as DiscordInteraction
  } catch {
    return null
  }
  // Type 1 is PING — handled at route layer (responds with {type:1} pong).
  if (body.type === 1) return null
  // Type 2 is APPLICATION_COMMAND (slash). Type 3 is MESSAGE_COMPONENT.
  if (body.type !== 2) return null
  const cmd = body.data?.name ?? ""
  const textOption = body.data?.options?.find(
    (o) => o.name === "text" || o.name === "query" || o.name === "message",
  )
  const text = textOption ? String(textOption.value) : `/${cmd}`
  const user = body.member?.user ?? body.user
  if (!user) return null
  return {
    platform_message_id: body.id,
    sender_id: user.id,
    sender_display_name: user.username ?? null,
    chat_target: { type: "direct", id: body.channel_id ?? "interaction" },
    text,
    attachments: [],
    received_at: new Date(),
    // raw_payload includes the interaction token — needed for sendOutbound.
    raw_payload: body,
  }
}

async function sendOutbound(
  chatbot: Chatbot,
  _target: ChatTarget,
  message: OutgoingMessage,
): Promise<SendResult> {
  const appId = chatbot.auth.application_id
  if (!appId) return { ok: false, error: "application_id missing" }
  // For interactions, we need the token. We expect callers to pass the
  // original interaction id+token via `target.id` formatted as
  // "INTERACTION:<id>:<token>". The webhook route layer constructs this.
  if (!_target.id.startsWith("INTERACTION:")) {
    return { ok: false, error: "discord requires INTERACTION:<id>:<token> target.id" }
  }
  const [, , token] = _target.id.split(":")
  if (!token) return { ok: false, error: "interaction token missing in target.id" }
  // Use the follow-up webhook (works after the initial deferred response).
  const url = `https://discord.com/api/v10/webhooks/${appId}/${token}`
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ content: message.text }),
      signal: AbortSignal.timeout(10_000),
    })
    if (!res.ok) {
      return { ok: false, error: `discord_${res.status}: ${await res.text().catch(() => "")}` }
    }
    const j = (await res.json().catch(() => null)) as { id?: string } | null
    return { ok: true, message_id: j?.id, chars_sent: message.text.length }
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) }
  }
}

function formatMessage(text: string): string {
  return formatForPlatform(text, "discord")
}

function getSetupInstructions(chatbot: Chatbot) {
  return {
    steps: [
      {
        title: "Create the app",
        body: "Go to https://discord.com/developers/applications → New Application. Name it. Sidebar → Bot → Add Bot → confirm.",
      },
      {
        title: "Bot token",
        body: "Sidebar → Bot → Reset Token if needed. Copy and paste above as `bot_token`.",
      },
      {
        title: "Application ID + Public Key",
        body: "Sidebar → General Information → copy *Application ID* and *Public Key*. Paste above as `application_id` and `public_key`.",
      },
      {
        title: "Invite the bot",
        body: "Sidebar → OAuth2 → URL Generator → scopes: `bot`, `applications.commands` → permissions: Send Messages, Use Slash Commands → open URL → invite to your server.",
      },
      {
        title: "Set Interactions Endpoint URL",
        body: "Sidebar → General Information → *Interactions Endpoint URL*. Paste the URL below and save. Discord will ping it to verify the Ed25519 signature handshake.",
        copyable: chatbot.webhook_url ?? "",
      },
      {
        title: "Register slash commands",
        body: "Use Discord's REST API to register a `/ask` command with a `text` string option. Once registered, type `/ask <message>` in your server.",
      },
    ],
  }
}

export const discordAdapter: PlatformAdapter = {
  platform: "discord",
  verifyInbound,
  parseInbound,
  sendOutbound,
  formatMessage,
  maxMessageChars: maxCharsFor("discord"),
  getSetupInstructions,
}

export const discordTemplate: PlatformTemplate = {
  platform: "discord",
  label: "Discord",
  icon: "🎮",
  color: "#5865F2",
  description: "Discord slash commands via Interactions Endpoint.",
  fields: [
    { key: "bot_token", label: "Bot Token", type: "password", required: true },
    { key: "application_id", label: "Application ID", type: "text", required: true },
    { key: "public_key", label: "Public Key", type: "text", required: true, helpText: "Ed25519 hex from Discord dev portal" },
  ],
  setupInstructions:
    "Create a Discord application at discord.com/developers/applications. Set Interactions Endpoint URL to this bot's webhook.",
  defaultPersonality: "",
  defaultAllowedTools: ["*"],
  defaultRequireConfirmPatterns: DEFAULT_CONFIRM_PATTERNS,
}
