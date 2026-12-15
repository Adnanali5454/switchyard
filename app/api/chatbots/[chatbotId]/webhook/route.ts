/**
 * POST /api/chatbots/[chatbotId]/webhook: the inbound endpoint for every
 * platform except web chat.
 *
 *   1. Load the bot (404 if unknown or the id is not a UUID).
 *   2. Platform handshakes: Slack url_verification, Discord PING.
 *   3. Verify the signature or secret with the platform adapter.
 *   4. Parse, admit (dedupe, allow list, rate limit).
 *   5. Acknowledge at once and answer after the response with after(),
 *      so slow model calls never trip the platform's retry timer.
 *
 * Rejected or ignored requests still get 200 so platforms do not retry them,
 * except a failed signature check, which gets 401.
 */
import { after, NextResponse } from "next/server"

import { completeAudit, startAudit } from "@/lib/chatbots/audit"
import { admit, answer, deliverViaAdapter, replyTargetFor } from "@/lib/chatbots/pipeline"
import { getAdapter } from "@/lib/chatbots/registry"
import { getChatbot } from "@/lib/chatbots/service"
import { isUuid } from "@/lib/chatbots/validation"

export const dynamic = "force-dynamic"
export const runtime = "nodejs"
export const maxDuration = 60

export async function POST(req: Request, ctx: { params: Promise<{ chatbotId: string }> }) {
  const { chatbotId } = await ctx.params
  const chatbot = isUuid(chatbotId) ? await getChatbot(chatbotId).catch(() => null) : null
  if (!chatbot || chatbot.platform === "webchat") {
    return NextResponse.json({ ok: false, error: "not_found" }, { status: 404 })
  }

  const rawBody = await req.text()
  const startedAt = Date.now()
  const adapter = getAdapter(chatbot.platform)

  // Slack asks for the challenge back when the Events URL is saved. Verify
  // the signature first so nobody can probe which bot ids exist.
  if (chatbot.platform === "slack" && rawBody.includes('"url_verification"')) {
    const verified = await adapter.verifyInbound({ req, rawBody }, chatbot)
    if (!verified.ok) return new NextResponse("invalid signature", { status: 401 })
    try {
      const parsed = JSON.parse(rawBody) as { type?: string; challenge?: string }
      if (parsed.type === "url_verification" && typeof parsed.challenge === "string") {
        return new NextResponse(parsed.challenge, { status: 200, headers: { "Content-Type": "text/plain" } })
      }
    } catch {
      /* fall through */
    }
  }

  const verify = await adapter.verifyInbound({ req, rawBody }, chatbot)
  if (!verify.ok) {
    const auditId = await startAudit({
      chatbot_id: chatbot.id,
      platform: chatbot.platform,
      raw_text: null,
      initial_status: "rejected_auth",
    }).catch(() => null)
    if (auditId && auditId !== "duplicate") {
      await completeAudit(auditId, {
        status: "rejected_auth",
        error_message: `verify_failed:${verify.reason}`,
        total_latency_ms: Date.now() - startedAt,
      }).catch(() => {})
    }
    // Discord requires a 401 for bad signatures on its endpoint check.
    return new NextResponse("invalid request", { status: 401 })
  }

  // Discord PING (type 1) completes the Interactions Endpoint URL check.
  if (chatbot.platform === "discord") {
    try {
      if ((JSON.parse(rawBody) as { type?: number }).type === 1) {
        return NextResponse.json({ type: 1 })
      }
    } catch {
      /* fall through */
    }
  }

  if (chatbot.status !== "active") return NextResponse.json({ ok: true, note: "inactive" })

  const message = adapter.parseInbound(rawBody, chatbot)
  if (!message) return NextResponse.json({ ok: true })

  const admitted = await admit(chatbot, message, startedAt, { enforceAllowList: true })
  if (!admitted.ok) {
    if (chatbot.platform === "discord" && admitted.reason !== "duplicate") {
      // Discord needs an interaction response; answer privately.
      return NextResponse.json({
        type: 4,
        data: {
          content: admitted.reason === "rate_limited" ? "Slow down a little and try again." : "You are not on this bot's allow list.",
          flags: 64,
        },
      })
    }
    return NextResponse.json({ ok: true })
  }

  const target = replyTargetFor(chatbot, message)
  after(() =>
    answer(chatbot, message, admitted.auditId, startedAt, (reply) => deliverViaAdapter(chatbot, target, reply)).then(
      () => undefined,
    ),
  )

  if (chatbot.platform === "discord") {
    return NextResponse.json({ type: 5 /* deferred channel message */ })
  }
  return NextResponse.json({ ok: true })
}
