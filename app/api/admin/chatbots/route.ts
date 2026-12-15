/**
 * GET  /api/admin/chatbots  list bots (credentials masked)
 * POST /api/admin/chatbots  create a bot; platform template defaults fill
 *                           anything not given
 */
import { NextResponse } from "next/server"

import { requireAdmin } from "@/lib/admin-auth"
import { serverError } from "@/lib/api-response"
import { getAdapter, getTemplate } from "@/lib/chatbots/registry"
import { createChatbot, getChatbots, publicChatbot } from "@/lib/chatbots/service"
import { CreateBody, crossFieldError, issuesOf } from "@/lib/chatbots/validation"

export const dynamic = "force-dynamic"
export const runtime = "nodejs"

export async function GET() {
  const guard = await requireAdmin()
  if (guard) return guard
  try {
    const bots = await getChatbots()
    return NextResponse.json({ chatbots: bots.map(publicChatbot) })
  } catch (err) {
    return serverError(err, { tag: "chatbots:list" })
  }
}

export async function POST(req: Request) {
  const guard = await requireAdmin()
  if (guard) return guard
  let body: unknown
  try {
    body = await req.json()
  } catch {
    return NextResponse.json({ error: "Body must be JSON" }, { status: 400 })
  }
  const parsed = CreateBody.safeParse(body)
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid body", issues: issuesOf(parsed.error) }, { status: 400 })
  }
  const input = parsed.data
  const template = getTemplate(input.platform)
  const missing = template.fields.filter((f) => f.required && !input.auth?.[f.key]?.trim()).map((f) => f.label)
  if (missing.length) {
    return NextResponse.json({ error: `Missing: ${missing.join(", ")}` }, { status: 400 })
  }
  const crossError = crossFieldError(input.platform, { allowed_origins: input.allowed_origins ?? [] })
  if (crossError) return NextResponse.json({ error: crossError }, { status: 400 })

  try {
    const { auto_register_webhook, ...rest } = input
    const created = await createChatbot({
      ...rest,
      auth: Object.fromEntries(Object.entries(rest.auth ?? {}).filter(([, v]) => v.trim() !== "")),
      allowed_tools: rest.allowed_tools ?? template.defaultAllowedTools,
      require_confirm_patterns: rest.require_confirm_patterns ?? template.defaultRequireConfirmPatterns,
      personality_override: rest.personality_override ?? (template.defaultPersonality || null),
    })
    let registration: { ok: boolean; error?: string } | null = null
    const adapter = getAdapter(created.platform)
    if (auto_register_webhook && adapter.registerWebhook && created.webhook_url) {
      registration = await adapter.registerWebhook(created, created.webhook_url).catch((err: unknown) => ({
        ok: false,
        error: err instanceof Error ? err.message : String(err),
      }))
    }
    return NextResponse.json({ chatbot: publicChatbot(created), registration }, { status: 201 })
  } catch (err) {
    return serverError(err, { tag: "chatbots:create" })
  }
}
