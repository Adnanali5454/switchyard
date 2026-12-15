/**
 * Two-step confirmation: works across every platform.
 *
 *   1. NL layer detects a tool call matching require_confirm_patterns.
 *   2. Instead of executing, it calls createPendingConfirmation.
 *   3. Bot replies "Confirm with YES within 60s".
 *   4. Router checks getActivePending FIRST on next message.
 *   5. "YES" → execute deferred tool call; anything else → cancel.
 */
import { sql } from "@/lib/db"

const DEFAULT_TTL_SECONDS = 60

export interface PendingAction {
  tool_name: string
  args: unknown
  preview_text: string
}

export interface PendingRow {
  id: string
  chatbot_id: string
  sender_id: string
  pending_action: PendingAction
  created_at: string
  expires_at: string
}

export async function createPendingConfirmation(
  chatbot_id: string,
  sender_id: string,
  pending_action: PendingAction,
  ttl_seconds = DEFAULT_TTL_SECONDS,
): Promise<PendingRow> {
  // Supersede any prior unconsumed pending for this (chatbot, sender)
  // so a stray YES never targets the wrong action.
  await sql`
    UPDATE chatbot_pending_confirmation
       SET consumed = TRUE,
           consumed_at = NOW(),
           consumed_outcome = 'superseded'
     WHERE chatbot_id = ${chatbot_id}
       AND sender_id = ${sender_id}
       AND consumed = FALSE
  `
  const rows = (await sql`
    INSERT INTO chatbot_pending_confirmation
      (chatbot_id, sender_id, pending_action, expires_at)
    VALUES (
      ${chatbot_id},
      ${sender_id},
      ${JSON.stringify(pending_action)}::jsonb,
      NOW() + (${ttl_seconds}::int * INTERVAL '1 second')
    )
    RETURNING id, chatbot_id, sender_id, pending_action, created_at, expires_at
  `) as PendingRow[]
  return rows[0]!
}

export async function getActiveConfirmation(
  chatbot_id: string,
  sender_id: string,
): Promise<PendingRow | null> {
  const rows = (await sql`
    SELECT id, chatbot_id, sender_id, pending_action, created_at, expires_at
      FROM chatbot_pending_confirmation
     WHERE chatbot_id = ${chatbot_id}
       AND sender_id = ${sender_id}
       AND consumed = FALSE
       AND expires_at > NOW()
     ORDER BY created_at DESC
     LIMIT 1
  `) as PendingRow[]
  return rows[0] ?? null
}

export type ConsumeOutcome = "executed" | "cancelled" | "expired" | "superseded"

export async function consumeConfirmation(
  id: string,
  outcome: ConsumeOutcome,
): Promise<void> {
  await sql`
    UPDATE chatbot_pending_confirmation
       SET consumed = TRUE,
           consumed_at = NOW(),
           consumed_outcome = ${outcome}
     WHERE id = ${id}
  `
}
