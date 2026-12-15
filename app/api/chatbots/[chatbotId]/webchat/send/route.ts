/**
 * POST /api/chatbots/[chatbotId]/webchat/send
 *
 * The widget posts { text } with "Authorization: Bearer <session token>".
 * The message goes through the same pipeline as every other platform and
 * the reply comes back in the response body. The sender is the session id
 * from the verified token, so visitors cannot see or confirm each other's
 * conversations.
 */
import { NextResponse } from "next/server"

import { admit, answer } from "@/lib/chatbots/pipeline"
import { parseWebchatMessage, verifySession } from "@/lib/chatbots/platforms/webchat"
import { getChatbot } from "@/lib/chatbots/service"
import { isUuid } from "@/lib/chatbots/validation"
import { corsHeaders, originAllowed } from "@/lib/chatbots/webchat-http"

export const dynamic = "force-dynamic"
export const runtime = "nodejs"
export const maxDuration = 60

async function load(id: string) {
  const bot = isUuid(id) ? await getChatbot(id).catch(() => null) : null
  return bot && bot.platform === "webchat" ? bot : null
}

export async function OPTIONS(req: Request, ctx: { params: Promise<{ chatbotId: string }> }) {
  const chatbot = await load((await ctx.params).chatbotId)
  if (!chatbot) return new NextResponse(null, { status: 404 })
  return new NextResponse(null, { status: 204, headers: corsHeaders(chatbot, req.headers.get("origin")) })
}

export async function POST(req: Request, ctx: { params: Promise<{ chatbotId: string }> }) {
  const chatbot = await load((await ctx.params).chatbotId)
  if (!chatbot) return NextResponse.json({ ok: false, error: "not_found" }, { status: 404 })
  const origin = req.headers.get("origin")
  if (!originAllowed(chatbot, origin)) {
    return NextResponse.json({ ok: false, error: "forbidden_origin" }, { status: 403 })
  }
  const headers = corsHeaders(chatbot, origin)
  if (chatbot.status !== "active") {
    return NextResponse.json({ ok: false, error: "inactive" }, { status: 503, headers })
  }

  const auth = req.headers.get("authorization") ?? ""
  const session = auth.startsWith("Bearer ") ? verifySession(auth.slice(7), chatbot.webhook_secret) : null
  if (!session || session.chatbot_id !== chatbot.id) {
    return NextResponse.json({ ok: false, error: "unauthorized" }, { status: 401, headers })
  }

  const startedAt = Date.now()
  const message = parseWebchatMessage(await req.text(), session.session_id)
  if (!message) {
    return NextResponse.json({ ok: false, error: "invalid_message" }, { status: 400, headers })
  }

  const admitted = await admit(chatbot, message, startedAt, { enforceAllowList: false })
  if (!admitted.ok) {
    const status = admitted.reason === "rate_limited" ? 429 : 409
    return NextResponse.json({ ok: false, error: admitted.reason }, { status, headers })
  }

  const result = await answer(chatbot, message, admitted.auditId, startedAt, null)
  return NextResponse.json({ ok: true, reply: result.reply, status: result.status }, { headers })
}
