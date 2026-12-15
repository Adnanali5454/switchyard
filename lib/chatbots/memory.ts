/**
 * Short conversation memory, rebuilt from the audit log.
 *
 * The last N completed language-model exchanges with the same sender are
 * replayed as user/assistant turns. A /reset command writes an audit row
 * with intent "slash:/reset"; memory never reaches back past it.
 */
import { sql } from "@/lib/db"
import type { TextMessage } from "@/lib/llm"

import { MAX_MEMORY_TURNS } from "./defaults"

export async function loadMemory(
  chatbot_id: string,
  sender_id: string,
  turns: number,
): Promise<TextMessage[]> {
  const limit = Math.max(0, Math.min(MAX_MEMORY_TURNS, Math.floor(turns)))
  if (limit === 0) return []
  const rows = (await sql`
    SELECT raw_text, reply_text
      FROM chatbot_audit_log
     WHERE chatbot_id = ${chatbot_id}
       AND sender_id = ${sender_id}
       AND detected_intent = 'nl'
       AND status = 'executed'
       AND reply_text IS NOT NULL
       AND raw_text IS NOT NULL
       AND received_at > NOW() - INTERVAL '24 hours'
       AND received_at > COALESCE((
             SELECT MAX(received_at) FROM chatbot_audit_log
              WHERE chatbot_id = ${chatbot_id}
                AND sender_id = ${sender_id}
                AND detected_intent = 'slash:/reset'
           ), '-infinity'::timestamptz)
     ORDER BY received_at DESC
     LIMIT ${limit}
  `) as Array<{ raw_text: string; reply_text: string }>
  const out: TextMessage[] = []
  for (const r of rows.reverse()) {
    out.push({ role: "user", content: r.raw_text })
    out.push({ role: "assistant", content: r.reply_text })
  }
  return out
}
