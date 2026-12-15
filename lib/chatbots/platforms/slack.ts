/**
 * Slack adapter.
 *
 * Verify: X-Slack-Request-Timestamp + X-Slack-Signature (HMAC-SHA256) +
 *   stale-timestamp rejection (>5 min).
 * Parse: Events API (`{ type:'event_callback', event:{...} }`) and
 *   `app_mention` events. URL-verification handshake is handled at the
 *   route layer (special-case before adapter invocation).
 * Send: POST https://slack.com/api/chat.postMessage.
 * Register: cannot programmatically — manual in Slack app config.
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

interface SlackEvent {
  type: string
  user?: string
  text?: string
  channel?: string
  ts?: string
  bot_id?: string
  thread_ts?: string
}

interface SlackEventCallback {
  type: "event_callback" | "url_verification"
  event?: SlackEvent
  team_id?: string
  challenge?: string
}

async function verifyInbound(
  input: AdapterRequest,
  chatbot: Chatbot,
): Promise<VerifyResult> {
  const signingSecret = chatbot.auth.signing_secret
  if (!signingSecret) return { ok: false, reason: "bad_secret" }

  const timestamp = input.req.headers.get("x-slack-request-timestamp")
  const signature = input.req.headers.get("x-slack-signature")
  if (!timestamp || !signature) return { ok: false, reason: "bad_signature" }

  const tsNum = parseInt(timestamp, 10)
  if (!Number.isFinite(tsNum) || Math.abs(Date.now() / 1000 - tsNum) > 300) {
    return { ok: false, reason: "stale_timestamp" }
  }

  const baseString = `v0:${timestamp}:${input.rawBody}`
  const expected =
    "v0=" + crypto.createHmac("sha256", signingSecret).update(baseString).digest("hex")
  const a = Buffer.from(signature)
  const b = Buffer.from(expected)
  if (a.length !== b.length) return { ok: false, reason: "bad_signature" }
  if (!crypto.timingSafeEqual(a, b)) return { ok: false, reason: "bad_signature" }
  return { ok: true }
}

function parseInbound(rawBody: string, _chatbot: Chatbot): IncomingMessage | null {
  let body: SlackEventCallback
  try {
    body = JSON.parse(rawBody) as SlackEventCallback
  } catch {
    return null
  }
  // URL-verification is handled at the route layer before adapter call.
  if (body.type === "url_verification") return null
  if (body.type !== "event_callback" || !body.event) return null
  const ev = body.event
  // Ignore bot's own messages.
  if (ev.bot_id) return null
  // Only `message` (DM) and `app_mention` events.
  if (ev.type !== "message" && ev.type !== "app_mention") return null
  if (!ev.text || !ev.text.trim()) return null
  const stripped = ev.text.replace(/<@[A-Z0-9]+>/g, "").trim()
  if (!stripped) return null
  return {
    platform_message_id: ev.ts ?? `slack-${Date.now()}`,
    sender_id: ev.user ?? "anonymous",
    sender_display_name: null,
    chat_target: {
      type: ev.channel?.startsWith("D") ? "direct" : "channel",
      id: ev.channel ?? "unknown",
      thread_id: ev.thread_ts,
    },
    text: stripped,
    attachments: [],
    received_at: new Date(),
    raw_payload: body,
  }
}

async function sendOutbound(
  chatbot: Chatbot,
  target: ChatTarget,
  message: OutgoingMessage,
): Promise<SendResult> {
  const token = chatbot.auth.bot_token
  if (!token) return { ok: false, error: "bot_token missing" }
  let res: Response
  try {
    res = await fetch("https://slack.com/api/chat.postMessage", {
      method: "POST",
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        channel: target.id,
        text: message.text,
        mrkdwn: true,
        ...(target.thread_id ? { thread_ts: target.thread_id } : {}),
      }),
      signal: AbortSignal.timeout(10_000),
    })
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) }
  }
  const j = (await res.json().catch(() => null)) as
    | { ok?: boolean; ts?: string; error?: string }
    | null
  if (!j?.ok) return { ok: false, error: j?.error ?? `slack_${res.status}` }
  return { ok: true, message_id: j.ts, chars_sent: message.text.length }
}

function formatMessage(text: string): string {
  return formatForPlatform(text, "slack")
}

function getSetupInstructions(chatbot: Chatbot) {
  return {
    steps: [
      {
        title: "Create a Slack app",
        body: "Go to https://api.slack.com/apps → Create New App → From scratch. Name it, pick your workspace.",
      },
      {
        title: "Bot Token Scopes",
        body: "Sidebar → OAuth & Permissions → add scopes: `chat:write`, `im:history`, `im:read`, `app_mentions:read`, `commands`.",
      },
      {
        title: "Install + token",
        body: "Click **Install to Workspace**, authorize. Copy the *Bot User OAuth Token* (`xoxb-…`) and paste above as `bot_token`.",
      },
      {
        title: "Signing secret",
        body: "Sidebar → Basic Information → copy *Signing Secret* and paste above as `signing_secret`.",
      },
      {
        title: "Wire up Event Subscriptions",
        body: "Sidebar → Event Subscriptions → toggle ON → Request URL = the URL below. Then subscribe to bot events: `message.im`, `app_mention`.",
        copyable: chatbot.webhook_url ?? "",
      },
      {
        title: "Reinstall",
        body: "After scope/event changes, reinstall the app to the workspace. Test by DMing the bot.",
      },
    ],
  }
}

export const slackAdapter: PlatformAdapter = {
  platform: "slack",
  verifyInbound,
  parseInbound,
  sendOutbound,
  formatMessage,
  maxMessageChars: maxCharsFor("slack"),
  getSetupInstructions,
  // No registerWebhook — Slack requires manual config.
}

export const slackTemplate: PlatformTemplate = {
  platform: "slack",
  label: "Slack",
  icon: "💬",
  color: "#4A154B",
  description: "Slack workspace bot (DMs + channel mentions).",
  fields: [
    { key: "bot_token", label: "Bot User OAuth Token", type: "password", required: true, placeholder: "xoxb-…" },
    { key: "signing_secret", label: "Signing Secret", type: "password", required: true },
    { key: "app_id", label: "App ID", type: "text", required: false },
    { key: "team_id", label: "Team / Workspace ID", type: "text", required: false },
  ],
  setupInstructions:
    "Create a Slack app at api.slack.com/apps. Webhook URL must be set manually in Event Subscriptions.",
  defaultPersonality: "",
  defaultAllowedTools: ["*"],
  defaultRequireConfirmPatterns: DEFAULT_CONFIRM_PATTERNS,
}
