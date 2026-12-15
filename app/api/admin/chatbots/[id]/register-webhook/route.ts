/**
 * POST /api/admin/chatbots/[id]/register-webhook
 *
 * For platforms whose adapters implement `registerWebhook` (Telegram so
 * far), this calls the platform API to set the webhook URL. Other
 * platforms return { ok: false, manual: true } so the UI knows to
 * direct the operator to a manual setup step.
 */
import { NextResponse } from "next/server"

import { requireAdmin } from "@/lib/admin-auth"
import { serverError } from "@/lib/api-response"
import { getAdapter } from "@/lib/chatbots/registry"
import { getChatbot } from "@/lib/chatbots/service"
import { isUuid } from "@/lib/chatbots/validation"

export const dynamic = "force-dynamic"
export const runtime = "nodejs"

export async function POST(
  _req: Request,
  ctx: { params: Promise<{ id: string }> },
) {
  const guard = await requireAdmin()
  if (guard) return guard
  try {
    const { id } = await ctx.params
    if (!isUuid(id)) return NextResponse.json({ error: "not_found" }, { status: 404 })
    const chatbot = await getChatbot(id)
    if (!chatbot) return NextResponse.json({ error: "not_found" }, { status: 404 })
    if (!chatbot.webhook_url) {
      return NextResponse.json(
        { error: "webhook_url not set on this bot" },
        { status: 400 },
      )
    }
    const adapter = getAdapter(chatbot.platform)
    if (!adapter.registerWebhook) {
      return NextResponse.json({ ok: false, manual: true })
    }
    const result = await adapter.registerWebhook(chatbot, chatbot.webhook_url)
    return NextResponse.json({ ok: true, result })
  } catch (err) {
    return serverError(err, { tag: "chatbots:register-webhook" })
  }
}
