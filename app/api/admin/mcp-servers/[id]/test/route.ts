/** POST /api/admin/mcp-servers/[id]/test: connect, list tools, record health. */
import { NextResponse } from "next/server"

import { requireAdmin } from "@/lib/admin-auth"
import { serverError } from "@/lib/api-response"
import { isUuid } from "@/lib/chatbots/validation"
import { getServer, invalidateToolCache, probeServer } from "@/lib/mcp/servers"

export const dynamic = "force-dynamic"
export const runtime = "nodejs"

export async function POST(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const guard = await requireAdmin()
  if (guard) return guard
  const { id } = await ctx.params
  if (!isUuid(id)) return NextResponse.json({ error: "not_found" }, { status: 404 })
  try {
    const server = await getServer(id)
    if (!server) return NextResponse.json({ error: "not_found" }, { status: 404 })
    const probe = await probeServer(server)
    invalidateToolCache()
    return NextResponse.json({
      ok: probe.ok,
      error: probe.error,
      server_info: probe.serverInfo ?? null,
      tools: probe.tools.map((t) => ({ name: t.name, description: t.description })),
    })
  } catch (err) {
    return serverError(err, { tag: "mcp:test" })
  }
}
