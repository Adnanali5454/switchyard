/**
 * Per-chatbot, per-sender sliding-window rate limit.
 * Counts audit rows from the last minute. The current message already has
 * its audit row, so "current" includes it.
 */
import { sql } from "@/lib/db"

export async function checkRateLimit(
  chatbot_id: string,
  sender_id: string,
  limit_per_min: number,
): Promise<{ ok: boolean; current: number; limit: number }> {
  const rows = (await sql`
    SELECT COUNT(*)::int AS n
      FROM chatbot_audit_log
     WHERE chatbot_id = ${chatbot_id}
       AND sender_id = ${sender_id}
       AND received_at > NOW() - INTERVAL '1 minute'
  `) as Array<{ n: number }>
  const current = rows[0]?.n ?? 0
  return { ok: current <= limit_per_min, current, limit: limit_per_min }
}
