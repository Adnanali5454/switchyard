/**
 * GET /api/admin/chatbots/templates — return platform templates for the
 * admin UI builder wizard.
 */
import { NextResponse } from "next/server"

import { requireAdmin } from "@/lib/admin-auth"
import { PLATFORM_TEMPLATES } from "@/lib/chatbots/registry"

export const dynamic = "force-dynamic"
export const runtime = "nodejs"

export async function GET() {
  const guard = await requireAdmin()
  if (guard) return guard
  return NextResponse.json({
    templates: Object.values(PLATFORM_TEMPLATES),
  })
}
