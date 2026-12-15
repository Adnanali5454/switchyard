/**
 * The shared path every inbound message takes, whatever the platform:
 *
 *   admit()   audit row (drops platform retries), allow list, rate limit
 *   answer()  route (confirmation / slash command / language layer),
 *             deliver the reply, complete the audit row, bump counters
 */
import { completeAudit, startAudit } from "./audit"
import { chunkForPlatform } from "./markdown"
import { checkRateLimit } from "./rate-limit"
import { getAdapter } from "./registry"
import { route } from "./router"
import { incrementMessageCount } from "./service"
import type { ChatTarget, Chatbot, IncomingMessage, RouteResult } from "./types"

export type AdmitResult =
  | { ok: true; auditId: string }
  | { ok: false; reason: "duplicate" | "rejected_whitelist" | "rate_limited"; auditId?: string }

export async function admit(
  chatbot: Chatbot,
  message: IncomingMessage,
  startedAt: number,
  opts: { enforceAllowList: boolean },
): Promise<AdmitResult> {
  const auditId = await startAudit({
    chatbot_id: chatbot.id,
    platform: chatbot.platform,
    sender_id: message.sender_id,
    sender_display_name: message.sender_display_name,
    platform_message_id: message.platform_message_id,
    raw_text: message.text,
  })
  if (auditId === "duplicate") return { ok: false, reason: "duplicate" }

  if (opts.enforceAllowList && chatbot.whitelist_enabled) {
    const allowed = chatbot.authorized_users.some((u) => u.platform_user_id === message.sender_id)
    if (!allowed) {
      await completeAudit(auditId, {
        status: "rejected_whitelist",
        total_latency_ms: Date.now() - startedAt,
      }).catch(() => {})
      return { ok: false, reason: "rejected_whitelist", auditId }
    }
  }

  const rl = await checkRateLimit(chatbot.id, message.sender_id, chatbot.rate_limit_per_min)
  if (!rl.ok) {
    await completeAudit(auditId, {
      status: "rate_limited",
      error_message: `${rl.current}/${rl.limit} per minute`,
      total_latency_ms: Date.now() - startedAt,
    }).catch(() => {})
    return { ok: false, reason: "rate_limited", auditId }
  }
  return { ok: true, auditId }
}

export interface DeliverOutcome {
  ok: boolean
  message_id?: string
  chars: number
  error?: string
}

/** Send a reply through the platform adapter, chunked to its size limit. */
export async function deliverViaAdapter(
  chatbot: Chatbot,
  target: ChatTarget,
  reply: string,
): Promise<DeliverOutcome> {
  const adapter = getAdapter(chatbot.platform)
  const chunks = chunkForPlatform(adapter.formatMessage(reply), chatbot.platform)
  let lastId: string | undefined
  let chars = 0
  for (const chunk of chunks) {
    const sent = await adapter.sendOutbound(chatbot, target, { text: chunk })
    if (!sent.ok) return { ok: false, message_id: lastId, chars, error: sent.error ?? "send_failed" }
    lastId = sent.message_id ?? lastId
    chars += sent.chars_sent ?? chunk.length
  }
  return { ok: true, message_id: lastId, chars }
}

/** Discord replies go to the interaction follow-up webhook, not the channel. */
export function replyTargetFor(chatbot: Chatbot, message: IncomingMessage): ChatTarget {
  if (chatbot.platform === "discord" && message.raw_payload) {
    const raw = message.raw_payload as { id?: string; token?: string }
    if (raw.id && raw.token) return { type: "direct", id: `INTERACTION:${raw.id}:${raw.token}` }
  }
  return message.chat_target
}

export async function answer(
  chatbot: Chatbot,
  message: IncomingMessage,
  auditId: string | null,
  startedAt: number,
  deliver: ((reply: string) => Promise<DeliverOutcome>) | null,
): Promise<RouteResult> {
  let result: RouteResult
  try {
    result = await route(chatbot, message)
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    result = {
      reply: "Something went wrong on my side. Please try again.",
      detected_intent: "error",
      tool_calls: [],
      status: "executed_error",
      error_message: msg,
    }
  }

  let delivery: DeliverOutcome = { ok: true, chars: result.reply.length }
  if (deliver) {
    try {
      delivery = await deliver(result.reply)
    } catch (err) {
      delivery = { ok: false, chars: 0, error: err instanceof Error ? err.message : String(err) }
    }
  }

  const errorText = delivery.ok ? result.error_message : `send_failed: ${delivery.error}`
  if (auditId) {
    await completeAudit(auditId, {
      detected_intent: result.detected_intent,
      tool_calls: result.tool_calls,
      status: delivery.ok ? result.status : "executed_error",
      result_summary: result.result_summary,
      error_message: errorText,
      reply_text: result.reply,
      reply_message_id: delivery.message_id ?? null,
      reply_chars: delivery.chars,
      model_used: result.model_used ?? null,
      total_latency_ms: Date.now() - startedAt,
    }).catch(() => {})
  }
  const failed = !delivery.ok || result.status === "executed_error"
  await incrementMessageCount(chatbot.id, failed ? (errorText ?? "error") : null).catch(() => {})
  return result
}
