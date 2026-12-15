/**
 * GET /api/chatbots/[chatbotId]/webchat/widget.js: the embeddable widget.
 * The script itself is public; the connect and send endpoints enforce the
 * bot's allowed origins.
 */
import { NextResponse } from "next/server"

import { getChatbot } from "@/lib/chatbots/service"
import { isUuid } from "@/lib/chatbots/validation"
import { widgetConfig } from "@/lib/chatbots/webchat-http"
import { widgetSource } from "@/lib/chatbots/webchat-widget"
import { publicSiteUrl } from "@/lib/site-url"

export const dynamic = "force-dynamic"
export const runtime = "nodejs"

export async function GET(_req: Request, ctx: { params: Promise<{ chatbotId: string }> }) {
  const { chatbotId } = await ctx.params
  const chatbot = isUuid(chatbotId) ? await getChatbot(chatbotId).catch(() => null) : null
  if (!chatbot || chatbot.platform !== "webchat" || chatbot.status !== "active") {
    return new NextResponse("// chat widget not available\n", {
      status: 404,
      headers: { "Content-Type": "application/javascript; charset=utf-8" },
    })
  }
  return new NextResponse(widgetSource(chatbot.id, publicSiteUrl(), widgetConfig(chatbot)), {
    headers: {
      "Content-Type": "application/javascript; charset=utf-8",
      "Cache-Control": "public, max-age=300",
      "Access-Control-Allow-Origin": "*",
    },
  })
}
