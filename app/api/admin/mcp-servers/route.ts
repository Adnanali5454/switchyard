/**
 * GET  /api/admin/mcp-servers  list servers (header values masked)
 * POST /api/admin/mcp-servers  register a server, then probe it
 */
import { NextResponse } from "next/server"

import { requireAdmin } from "@/lib/admin-auth"
import { serverError } from "@/lib/api-response"
import { issuesOf } from "@/lib/chatbots/validation"
import { createServer, listServers, probeServer, publicServer } from "@/lib/mcp/servers"
import { ServerBody } from "@/lib/mcp/validation"

export const dynamic = "force-dynamic"
export const runtime = "nodejs"

export async function GET() {
  const guard = await requireAdmin()
  if (guard) return guard
  try {
    return NextResponse.json({ servers: (await listServers()).map(publicServer) })
  } catch (err) {
    return serverError(err, { tag: "mcp:list" })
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
  const parsed = ServerBody.safeParse(body)
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid body", issues: issuesOf(parsed.error) }, { status: 400 })
  }
  try {
    const existing = await listServers()
    if (existing.some((s) => s.slug === parsed.data.slug)) {
      return NextResponse.json({ error: `The slug "${parsed.data.slug}" is already used` }, { status: 409 })
    }
    const server = await createServer(parsed.data)
    const probe = await probeServer(server)
    return NextResponse.json(
      { server: publicServer(server), probe: { ok: probe.ok, error: probe.error, tools: probe.tools.length } },
      { status: 201 },
    )
  } catch (err) {
    return serverError(err, { tag: "mcp:create" })
  }
}
