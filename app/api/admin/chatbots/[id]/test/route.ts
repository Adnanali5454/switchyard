/**
 * POST /api/admin/chatbots/[id]/test
 *
 * Runs the full router pipeline as if the message arrived from the
 * real platform, but BYPASSES platform delivery. The admin UI uses
 * this for the in-panel "Test" form.
 */
import { NextResponse } from "next/server"
import { z } from "zod"

import { requireAdmin } from "@/lib/admin-auth"
import { serverError } from "@/lib/api-response"
import { route } from "@/lib/chatbots/router"
import { getChatbot } from "@/lib/chatbots/service"
import { isUuid } from "@/lib/chatbots/validation"

export const dynamic = "force-dynamic"
export const runtime = "nodejs"
export const maxDuration = 60

const Body = z.object({
  sender_id: z.string().min(1),
  text: z.string().min(1).max(20_000),
})

export async function POST(
  req: Request,
  ctx: { params: Promise<{ id: string }> },
) {
  const guard = await requireAdmin()
  if (guard) return guard
  try {
    const { id } = await ctx.params
    if (!isUuid(id)) return NextResponse.json({ error: "not_found" }, { status: 404 })
    const parsed = Body.safeParse(await req.json())
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid body", issues: parsed.error.format() },
        { status: 400 },
      )
    }
    const chatbot = await getChatbot(id)
    if (!chatbot) return NextResponse.json({ error: "not_found" }, { status: 404 })

    const startedAt = Date.now()
    const result = await route(chatbot, {
      platform_message_id: `test-${Date.now()}`,
      sender_id: parsed.data.sender_id,
      sender_display_name: "admin-test",
      chat_target: { type: "direct", id: parsed.data.sender_id },
      text: parsed.data.text,
      attachments: [],
      received_at: new Date(),
      raw_payload: { test: true },
    })
    return NextResponse.json({
      ok: true,
      reply: result.reply,
      intent: result.detected_intent,
      status: result.status,
      tool_calls: result.tool_calls,
      latency_ms: Date.now() - startedAt,
    })
  } catch (err) {
    return serverError(err, { tag: "chatbots:test" })
  }
}
