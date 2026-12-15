/**
 * GET /api/admin/chatbots/[id]/setup-instructions — platform-specific
 * setup steps with this bot's webhook_url + secret pre-interpolated.
 */
import { NextResponse } from "next/server"

import { requireAdmin } from "@/lib/admin-auth"
import { serverError } from "@/lib/api-response"
import { getAdapter } from "@/lib/chatbots/registry"
import { getChatbot } from "@/lib/chatbots/service"
import { isUuid } from "@/lib/chatbots/validation"

export const dynamic = "force-dynamic"
export const runtime = "nodejs"

export async function GET(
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
    const adapter = getAdapter(chatbot.platform)
    const { steps } = adapter.getSetupInstructions(chatbot)
    return NextResponse.json({
      platform: chatbot.platform,
      webhook_url: chatbot.webhook_url,
      steps,
    })
  } catch (err) {
    return serverError(err, { tag: "chatbots:setup-instructions" })
  }
}
