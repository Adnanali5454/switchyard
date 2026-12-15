/**
 * GET /api/admin/tools[?chatbot=<id>]: the combined tool catalogue. With a
 * bot id, each tool is marked allowed / needs-confirmation for that bot.
 */
import { NextResponse } from "next/server"

import { requireAdmin } from "@/lib/admin-auth"
import { serverError } from "@/lib/api-response"
import { isToolAllowed, matchesAny } from "@/lib/chatbots/allowlist"
import { getChatbot } from "@/lib/chatbots/service"
import { isUuid } from "@/lib/chatbots/validation"
import { getToolCatalogue, invalidateToolCache } from "@/lib/mcp/servers"

export const dynamic = "force-dynamic"
export const runtime = "nodejs"

export async function GET(req: Request) {
  const guard = await requireAdmin()
  if (guard) return guard
  try {
    const url = new URL(req.url)
    if (url.searchParams.get("refresh") === "1") invalidateToolCache()
    const botId = url.searchParams.get("chatbot")
    const bot = botId && isUuid(botId) ? await getChatbot(botId) : null
    const { tools, errors } = await getToolCatalogue()
    return NextResponse.json({
      errors,
      tools: tools.map((t) => ({
        name: t.name,
        server: t.serverSlug,
        description: t.description,
        ...(bot
          ? {
              allowed: isToolAllowed(t.name, bot.allowed_tools, bot.forbidden_tools),
              needs_confirmation: matchesAny(t.name, bot.require_confirm_patterns),
            }
          : {}),
      })),
    })
  } catch (err) {
    return serverError(err, { tag: "tools:list" })
  }
}
