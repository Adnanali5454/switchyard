/**
 * Telegram adapter. Port of v1 Telegram bot wiring.
 *
 * Verify: X-Telegram-Bot-Api-Secret-Token header == chatbot.webhook_secret.
 * Parse: { message: { ... } } or { edited_message } or { callback_query }.
 * Send: POST https://api.telegram.org/bot{token}/sendMessage with parse_mode=Markdown.
 * Register: setWebhook with secret_token.
 */
import { DEFAULT_CONFIRM_PATTERNS } from "../defaults"
import { timingSafeEqualString } from "@/lib/crypto"

import {
  escapeForTelegramV1,
  formatForPlatform,
  maxCharsFor,
} from "../markdown"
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

interface TgMessage {
  message_id: number
  from?: { id: number; first_name?: string; last_name?: string; username?: string }
  chat: { id: number; type: string }
  text?: string
  date: number
}

interface TgUpdate {
  update_id: number
  message?: TgMessage
  edited_message?: TgMessage
  callback_query?: { id: string; from: TgMessage["from"]; message?: TgMessage }
}

async function verifyInbound(
  input: AdapterRequest,
  chatbot: Chatbot,
): Promise<VerifyResult> {
  const header = input.req.headers.get("x-telegram-bot-api-secret-token")
  if (!header || !timingSafeEqualString(header, chatbot.webhook_secret)) {
    return { ok: false, reason: "bad_signature" }
  }
  return { ok: true }
}

function parseInbound(rawBody: string, _chatbot: Chatbot): IncomingMessage | null {
  let update: TgUpdate
  try {
    update = JSON.parse(rawBody) as TgUpdate
  } catch {
    return null
  }
  const msg =
    update.message ?? update.edited_message ?? update.callback_query?.message
  if (!msg?.chat) return null
  if (!msg.text || !msg.text.trim()) return null
  const senderId = String(msg.from?.id ?? msg.chat.id)
  const name = [msg.from?.first_name, msg.from?.last_name]
    .filter(Boolean)
    .join(" ")
    .trim()
  return {
    platform_message_id: String(msg.message_id),
    sender_id: senderId,
    sender_display_name: name || msg.from?.username || null,
    chat_target: { type: "direct", id: String(msg.chat.id) },
    text: msg.text,
    attachments: [],
    received_at: new Date((msg.date || 0) * 1000) || new Date(),
    raw_payload: update,
  }
}

async function sendOutbound(
  chatbot: Chatbot,
  target: ChatTarget,
  message: OutgoingMessage,
): Promise<SendResult> {
  const token = chatbot.auth.bot_token
  if (!token) return { ok: false, error: "bot_token missing" }
  const url = `https://api.telegram.org/bot${token}/sendMessage`
  const body = {
    chat_id: target.id,
    text: message.text,
    parse_mode: "Markdown",
    disable_web_page_preview: true,
    ...(message.reply_to_message_id
      ? { reply_to_message_id: Number(message.reply_to_message_id) }
      : {}),
  }
  let res: Response
  try {
    res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(10_000),
    })
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) }
  }
  if (!res.ok) {
    // Retry without parse_mode if Telegram balks at our markdown.
    const fallbackBody = { ...body, parse_mode: undefined }
    const fallback = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(fallbackBody),
      signal: AbortSignal.timeout(10_000),
    }).catch(() => null)
    if (!fallback?.ok) {
      const errText = await res.text().catch(() => "")
      return { ok: false, error: `telegram_${res.status}: ${errText.slice(0, 200)}` }
    }
    const j = (await fallback.json().catch(() => null)) as { result?: { message_id?: number } } | null
    return {
      ok: true,
      message_id: j?.result?.message_id ? String(j.result.message_id) : undefined,
      chars_sent: message.text.length,
    }
  }
  const j = (await res.json().catch(() => null)) as { result?: { message_id?: number } } | null
  return {
    ok: true,
    message_id: j?.result?.message_id ? String(j.result.message_id) : undefined,
    chars_sent: message.text.length,
  }
}

function formatMessage(text: string): string {
  return formatForPlatform(text, "telegram")
}

function getSetupInstructions(chatbot: Chatbot) {
  return {
    steps: [
      {
        title: "Create the bot in Telegram",
        body: "Open Telegram → search **@BotFather** → send `/newbot`. Pick a name and a username (must end in `bot`). Copy the token BotFather returns.",
      },
      {
        title: "Paste the bot token",
        body: "Set `bot_token` in the form above to the token from BotFather.",
      },
      {
        title: "Auto-register the webhook",
        body: "After saving, click **Re-register webhook** in the chatbot detail view. Switchyard will call Telegram's setWebhook with this URL + a unique secret_token.",
        copyable: chatbot.webhook_url ?? "",
      },
      {
        title: "Test",
        body: "Search your bot's @username in Telegram, tap **Start**, send `/help`. You should see a reply.",
      },
    ],
  }
}

async function registerWebhook(
  chatbot: Chatbot,
  webhook_url: string,
): Promise<{ ok: boolean; error?: string } | null> {
  const token = chatbot.auth.bot_token
  if (!token) return { ok: false, error: "bot_token missing" }
  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/setWebhook`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        url: webhook_url,
        secret_token: chatbot.webhook_secret,
        allowed_updates: ["message", "edited_message", "callback_query"],
        drop_pending_updates: true,
      }),
    })
    const j = (await res.json().catch(() => ({}))) as { ok?: boolean; description?: string }
    if (!j.ok) return { ok: false, error: j.description ?? `telegram_${res.status}` }
    return { ok: true }
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) }
  }
}

export const telegramAdapter: PlatformAdapter = {
  platform: "telegram",
  verifyInbound,
  parseInbound,
  sendOutbound,
  formatMessage,
  maxMessageChars: maxCharsFor("telegram"),
  getSetupInstructions,
  registerWebhook,
}

export const telegramTemplate: PlatformTemplate = {
  platform: "telegram",
  label: "Telegram",
  icon: "✈️",
  color: "#0088CC",
  description: "Telegram bot via @BotFather. DM or group chats.",
  fields: [
    {
      key: "bot_token",
      label: "Bot Token",
      type: "password",
      required: true,
      placeholder: "123456789:ABC-your-token",
      helpText: "From @BotFather after /newbot",
    },
    {
      key: "bot_username",
      label: "Bot Username",
      type: "text",
      required: false,
      placeholder: "YourBotName",
      helpText: "Without the @ prefix; for display only",
    },
  ],
  setupInstructions:
    "Create the bot via @BotFather, paste the token, then click **Re-register webhook** in the chatbot detail.",
  defaultPersonality: "",
  defaultAllowedTools: ["*"],
  defaultRequireConfirmPatterns: DEFAULT_CONFIRM_PATTERNS,
}

// Used by adapters that want to escape user-controlled text into a
// Telegram-Markdown-safe form when constructing replies.
export { escapeForTelegramV1 as escapeTelegram }
