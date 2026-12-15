/**
 * GET    /api/admin/chatbots/[id]  one bot (credentials masked)
 * PATCH  /api/admin/chatbots/[id]  change settings; masked credential
 *                                  values keep the stored secret
 * DELETE /api/admin/chatbots/[id]  delete the bot and its history
 */
import { NextResponse } from "next/server"

import { requireAdmin } from "@/lib/admin-auth"
import { serverError } from "@/lib/api-response"
import { deleteChatbot, getChatbot, publicChatbot, saveChatbot } from "@/lib/chatbots/service"
import { crossFieldError, isUuid, issuesOf, mergePatch, PatchBody } from "@/lib/chatbots/validation"

export const dynamic = "force-dynamic"
export const runtime = "nodejs"

type Ctx = { params: Promise<{ id: string }> }

const notFound = () => NextResponse.json({ error: "not_found" }, { status: 404 })

export async function GET(_req: Request, ctx: Ctx) {
  const guard = await requireAdmin()
  if (guard) return guard
  const { id } = await ctx.params
  if (!isUuid(id)) return notFound()
  try {
    const bot = await getChatbot(id)
    return bot ? NextResponse.json({ chatbot: publicChatbot(bot) }) : notFound()
  } catch (err) {
    return serverError(err, { tag: "chatbots:get" })
  }
}

export async function PATCH(req: Request, ctx: Ctx) {
  const guard = await requireAdmin()
  if (guard) return guard
  const { id } = await ctx.params
  if (!isUuid(id)) return notFound()
  let body: unknown
  try {
    body = await req.json()
  } catch {
    return NextResponse.json({ error: "Body must be JSON" }, { status: 400 })
  }
  const parsed = PatchBody.safeParse(body)
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid body", issues: issuesOf(parsed.error) }, { status: 400 })
  }
  try {
    const current = await getChatbot(id)
    if (!current) return notFound()
    const next = mergePatch(current, parsed.data)
    const crossError = crossFieldError(current.platform, next)
    if (crossError) return NextResponse.json({ error: crossError }, { status: 400 })
    const saved = await saveChatbot(id, next)
    return saved ? NextResponse.json({ chatbot: publicChatbot(saved) }) : notFound()
  } catch (err) {
    return serverError(err, { tag: "chatbots:update" })
  }
}

export async function DELETE(_req: Request, ctx: Ctx) {
  const guard = await requireAdmin()
  if (guard) return guard
  const { id } = await ctx.params
  if (!isUuid(id)) return notFound()
  try {
    return (await deleteChatbot(id)) ? NextResponse.json({ ok: true }) : notFound()
  } catch (err) {
    return serverError(err, { tag: "chatbots:delete" })
  }
}
