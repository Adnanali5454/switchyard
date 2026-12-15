/**
 * chatbot_audit_log helpers. Every inbound message gets exactly one row:
 * startAudit when it arrives, completeAudit when it is answered or
 * rejected. Platform retries of the same message are detected by a unique
 * index on (chatbot, sender, platform message id).
 */
import { sql } from "@/lib/db"

import type { AuditStatus, ToolCallLog } from "./types"

export interface StartAuditInput {
  chatbot_id: string
  platform: string
  sender_id?: string | null
  sender_display_name?: string | null
  platform_message_id?: string | null
  raw_text?: string | null
  initial_status?: AuditStatus
}

/** Returns the new row id, or "duplicate" if this message was seen before. */
export async function startAudit(input: StartAuditInput): Promise<string | "duplicate"> {
  const rows = (await sql`
    INSERT INTO chatbot_audit_log
      (chatbot_id, platform, sender_id, sender_display_name, platform_message_id, raw_text, status)
    VALUES (
      ${input.chatbot_id}, ${input.platform}, ${input.sender_id ?? null},
      ${input.sender_display_name ?? null}, ${input.platform_message_id ?? null},
      ${input.raw_text?.slice(0, 20_000) ?? null}, ${input.initial_status ?? "received"}
    )
    ON CONFLICT DO NOTHING
    RETURNING id
  `) as Array<{ id: string }>
  return rows[0]?.id ?? "duplicate"
}

export interface CompleteAuditInput {
  detected_intent?: string | null
  tool_calls?: ToolCallLog[] | null
  status: AuditStatus
  result_summary?: string | null
  error_message?: string | null
  reply_text?: string | null
  reply_message_id?: string | null
  reply_chars?: number | null
  model_used?: string | null
  total_latency_ms: number
}

export async function completeAudit(audit_id: string, input: CompleteAuditInput): Promise<void> {
  await sql`
    UPDATE chatbot_audit_log
       SET detected_intent  = ${input.detected_intent ?? null},
           tool_calls       = ${input.tool_calls ? JSON.stringify(input.tool_calls) : null}::jsonb,
           status           = ${input.status},
           result_summary   = ${input.result_summary ?? null},
           error_message    = ${input.error_message?.slice(0, 2000) ?? null},
           reply_text       = ${input.reply_text?.slice(0, 20_000) ?? null},
           reply_message_id = ${input.reply_message_id ?? null},
           reply_chars      = ${input.reply_chars ?? null},
           model_used       = ${input.model_used ?? null},
           total_latency_ms = ${input.total_latency_ms},
           completed_at     = NOW()
     WHERE id = ${audit_id}
  `
}

export interface AuditRow {
  id: string
  chatbot_id: string
  received_at: string
  platform: string
  sender_id: string | null
  sender_display_name: string | null
  raw_text: string | null
  detected_intent: string | null
  tool_calls: unknown
  status: string
  result_summary: string | null
  error_message: string | null
  reply_text: string | null
  reply_chars: number | null
  model_used: string | null
  total_latency_ms: number | null
  completed_at: string | null
}

export async function getAuditLog(chatbot_id: string, limit = 100): Promise<AuditRow[]> {
  return (await sql`
    SELECT id, chatbot_id, received_at, platform, sender_id, sender_display_name, raw_text,
           detected_intent, tool_calls, status, result_summary, error_message, reply_text,
           reply_chars, model_used, total_latency_ms, completed_at
      FROM chatbot_audit_log
     WHERE chatbot_id = ${chatbot_id}
     ORDER BY received_at DESC
     LIMIT ${Math.max(1, Math.min(500, limit))}
  `) as AuditRow[]
}
