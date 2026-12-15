/**
 * PATCH  /api/admin/mcp-servers/[id]  change a server (masked header values are kept)
 * DELETE /api/admin/mcp-servers/[id]  remove it; its tools disappear from every bot
 */
import { NextResponse } from "next/server"

import { requireAdmin } from "@/lib/admin-auth"
import { serverError } from "@/lib/api-response"
import { isUuid, issuesOf } from "@/lib/chatbots/validation"
import { deleteServer, getServer, listServers, publicServer, updateServer } from "@/lib/mcp/servers"
import { mergeServer, ServerPatch } from "@/lib/mcp/validation"

export const dynamic = "force-dynamic"
export const runtime = "nodejs"

type Ctx = { params: Promise<{ id: string }> }
const notFound = () => NextResponse.json({ error: "not_found" }, { status: 404 })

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
  const parsed = ServerPatch.safeParse(body)
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid body", issues: issuesOf(parsed.error) }, { status: 400 })
  }
  try {
    const current = await getServer(id)
    if (!current) return notFound()
    const next = mergeServer(current, parsed.data)
    if (next.slug !== current.slug && (await listServers()).some((s) => s.slug === next.slug)) {
      return NextResponse.json({ error: `The slug "${next.slug}" is already used` }, { status: 409 })
    }
    const saved = await updateServer(id, next)
    return saved ? NextResponse.json({ server: publicServer(saved) }) : notFound()
  } catch (err) {
    return serverError(err, { tag: "mcp:update" })
  }
}

export async function DELETE(_req: Request, ctx: Ctx) {
  const guard = await requireAdmin()
  if (guard) return guard
  const { id } = await ctx.params
  if (!isUuid(id)) return notFound()
  try {
    return (await deleteServer(id)) ? NextResponse.json({ ok: true }) : notFound()
  } catch (err) {
    return serverError(err, { tag: "mcp:delete" })
  }
}
