/** GET /api/admin/chatbots/[id]/activity?limit=50: recent audit rows. */
import { NextResponse } from "next/server"

import { requireAdmin } from "@/lib/admin-auth"
import { serverError } from "@/lib/api-response"
import { getAuditLog } from "@/lib/chatbots/audit"
import { isUuid } from "@/lib/chatbots/validation"
import { validateInt } from "@/lib/validation"

export const dynamic = "force-dynamic"
export const runtime = "nodejs"

export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const guard = await requireAdmin()
  if (guard) return guard
  const { id } = await ctx.params
  if (!isUuid(id)) return NextResponse.json({ error: "not_found" }, { status: 404 })
  try {
    const limit = validateInt(new URL(req.url).searchParams.get("limit"), 50, 1, 200)
    return NextResponse.json({ activity: await getAuditLog(id, limit) })
  } catch (err) {
    return serverError(err, { tag: "chatbots:activity" })
  }
}
