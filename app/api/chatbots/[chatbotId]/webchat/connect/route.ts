/**
 * POST /api/chatbots/[chatbotId]/webchat/connect
 *
 * Starts a web chat session: returns a token (HS256, signed with the bot's
 * webhook secret, valid one hour) that carries a fresh random session id.
 * Only the bot's allowed origins may call it.
 */
import crypto from "node:crypto"

import { NextResponse } from "next/server"

import { signSession } from "@/lib/chatbots/platforms/webchat"
import { getChatbot } from "@/lib/chatbots/service"
import { isUuid } from "@/lib/chatbots/validation"
import { corsHeaders, originAllowed } from "@/lib/chatbots/webchat-http"

export const dynamic = "force-dynamic"
export const runtime = "nodejs"

const TTL_SECONDS = 3600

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
  const session_id = crypto.randomUUID()
  const token = signSession(chatbot.id, session_id, chatbot.webhook_secret, TTL_SECONDS)
  return NextResponse.json({ ok: true, session_id, token, expires_in: TTL_SECONDS }, { headers })
}
