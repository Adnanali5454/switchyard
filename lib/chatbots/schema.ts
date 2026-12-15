/**
 * Switchyard schema. Idempotent: every statement is safe on every boot.
 *
 *   mcp_servers                   MCP servers whose tools the bots can use
 *   chatbots                      one row per bot (per platform connection)
 *   chatbot_audit_log             one row per inbound message, every platform
 *   chatbot_pending_confirmation  the YES step in front of risky tool calls
 */
import { sql } from "@/lib/db"

import { DEFAULT_CONFIRM_PATTERNS, DEFAULT_FALLBACK_MODEL, DEFAULT_MEMORY_TURNS, DEFAULT_MODEL } from "./defaults"

export async function initChatbotsSchema(): Promise<void> {
  await sql`
    CREATE TABLE IF NOT EXISTS mcp_servers (
      id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      name              TEXT NOT NULL,
      slug              TEXT NOT NULL UNIQUE,
      url               TEXT NOT NULL,
      headers_encrypted TEXT NOT NULL DEFAULT '',
      enabled           BOOLEAN NOT NULL DEFAULT TRUE,
      tool_count        INTEGER NOT NULL DEFAULT 0,
      last_ok_at        TIMESTAMPTZ,
      last_error        TEXT,
      created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `

  await sql.query(
    `CREATE TABLE IF NOT EXISTS chatbots (
      id                       UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      name                     TEXT NOT NULL,
      description              TEXT,
      platform                 TEXT NOT NULL,
      status                   TEXT NOT NULL DEFAULT 'active',
      auth_encrypted           TEXT NOT NULL DEFAULT '',
      webhook_secret           TEXT NOT NULL,
      authorized_users         JSONB NOT NULL DEFAULT '[]'::jsonb,
      whitelist_enabled        BOOLEAN NOT NULL DEFAULT TRUE,
      personality_override     TEXT,
      model_id                 TEXT NOT NULL DEFAULT '${DEFAULT_MODEL}',
      fallback_model_id        TEXT DEFAULT '${DEFAULT_FALLBACK_MODEL}',
      max_nl_iterations        INTEGER NOT NULL DEFAULT 5,
      memory_turns             INTEGER NOT NULL DEFAULT ${DEFAULT_MEMORY_TURNS},
      allowed_tools            JSONB NOT NULL DEFAULT '["*"]'::jsonb,
      forbidden_tools          JSONB NOT NULL DEFAULT '[]'::jsonb,
      require_confirm_patterns JSONB NOT NULL DEFAULT '${JSON.stringify(DEFAULT_CONFIRM_PATTERNS)}'::jsonb,
      allowed_origins          JSONB NOT NULL DEFAULT '[]'::jsonb,
      rate_limit_per_min       INTEGER NOT NULL DEFAULT 60,
      webhook_url              TEXT,
      message_count            BIGINT NOT NULL DEFAULT 0,
      error_count              BIGINT NOT NULL DEFAULT 0,
      last_message_at          TIMESTAMPTZ,
      last_error               TEXT,
      last_error_at            TIMESTAMPTZ,
      created_at               TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at               TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )`,
  )
  await sql`CREATE INDEX IF NOT EXISTS idx_chatbots_platform_status ON chatbots (platform, status)`

  await sql`
    CREATE TABLE IF NOT EXISTS chatbot_audit_log (
      id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      chatbot_id          UUID NOT NULL REFERENCES chatbots(id) ON DELETE CASCADE,
      received_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      platform            TEXT NOT NULL,
      sender_id           TEXT,
      sender_display_name TEXT,
      platform_message_id TEXT,
      raw_text            TEXT,
      detected_intent     TEXT,
      tool_calls          JSONB,
      status              TEXT NOT NULL,
      result_summary      TEXT,
      error_message       TEXT,
      reply_text          TEXT,
      reply_message_id    TEXT,
      reply_chars         INTEGER,
      model_used          TEXT,
      total_latency_ms    INTEGER,
      completed_at        TIMESTAMPTZ
    )
  `
  await sql`CREATE INDEX IF NOT EXISTS idx_chatbot_audit_chatbot_received ON chatbot_audit_log (chatbot_id, received_at DESC)`
  await sql`CREATE INDEX IF NOT EXISTS idx_chatbot_audit_sender_recent ON chatbot_audit_log (chatbot_id, sender_id, received_at DESC)`
  await sql`
    CREATE UNIQUE INDEX IF NOT EXISTS idx_chatbot_audit_dedupe
      ON chatbot_audit_log (chatbot_id, sender_id, platform_message_id)
     WHERE platform_message_id IS NOT NULL AND platform_message_id <> ''
  `

  await sql`
    CREATE TABLE IF NOT EXISTS chatbot_pending_confirmation (
      id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      chatbot_id       UUID NOT NULL REFERENCES chatbots(id) ON DELETE CASCADE,
      sender_id        TEXT NOT NULL,
      pending_action   JSONB NOT NULL,
      created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      expires_at       TIMESTAMPTZ NOT NULL,
      consumed         BOOLEAN NOT NULL DEFAULT FALSE,
      consumed_at      TIMESTAMPTZ,
      consumed_outcome TEXT
    )
  `
  await sql`
    CREATE INDEX IF NOT EXISTS idx_chatbot_pending_lookup
      ON chatbot_pending_confirmation (chatbot_id, sender_id, expires_at)
     WHERE consumed = FALSE
  `
}
