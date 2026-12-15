/**
 * CRUD for the chatbots table.
 *
 * Platform credentials live in `auth_encrypted` (AES-256-GCM, ENCRYPTION_KEY)
 * and are decrypted into `auth` on read. Anything shown to the admin UI goes
 * through publicChatbot(), which masks them.
 */
import crypto from "node:crypto"

import { encryptJson, decryptJson, isKeyConfigured, maskSecrets } from "@/lib/crypto"
import { sql } from "@/lib/db"
import { publicSiteUrl } from "@/lib/site-url"

import { getTemplate } from "./registry"
import { DEFAULT_CONFIRM_PATTERNS, DEFAULT_FALLBACK_MODEL, DEFAULT_MEMORY_TURNS, DEFAULT_MODEL } from "./defaults"
import type { AuthorizedUser, Chatbot, ChatbotStatus, PlatformName } from "./types"

interface ChatbotRow extends Omit<Chatbot, "auth" | "message_count" | "error_count"> {
  auth_encrypted: string
  message_count: string | number
  error_count: string | number
}

function rowToChatbot(row: ChatbotRow): Chatbot {
  const { auth_encrypted, ...rest } = row
  return {
    ...rest,
    auth: decryptJson(auth_encrypted),
    authorized_users: row.authorized_users ?? [],
    allowed_tools: row.allowed_tools ?? ["*"],
    forbidden_tools: row.forbidden_tools ?? [],
    require_confirm_patterns: row.require_confirm_patterns ?? DEFAULT_CONFIRM_PATTERNS,
    allowed_origins: row.allowed_origins ?? [],
    memory_turns: row.memory_turns ?? DEFAULT_MEMORY_TURNS,
    message_count: Number(row.message_count),
    error_count: Number(row.error_count),
  }
}

/**
 * Safe for the admin UI: the webhook secret is dropped and every auth value
 * is masked except fields the platform template marks as plain text (such
 * as a widget title or a public key).
 */
export function publicChatbot(bot: Chatbot): Omit<Chatbot, "webhook_secret"> {
  const { webhook_secret: _secret, ...rest } = bot
  const plain = new Set(
    getTemplate(bot.platform)
      .fields.filter((f) => f.type === "text")
      .map((f) => f.key),
  )
  const masked = maskSecrets(bot.auth)
  const auth: Record<string, string> = {}
  for (const [k, v] of Object.entries(bot.auth)) auth[k] = plain.has(k) ? v : masked[k]!
  return { ...rest, auth }
}

function requireKey(): void {
  if (!isKeyConfigured()) {
    throw new Error("ENCRYPTION_KEY is not set (32+ characters); cannot store bot credentials")
  }
}

export async function getChatbots(): Promise<Chatbot[]> {
  const rows = (await sql`SELECT * FROM chatbots ORDER BY created_at DESC`) as ChatbotRow[]
  return rows.map(rowToChatbot)
}

export async function getChatbot(id: string): Promise<Chatbot | null> {
  const rows = (await sql`SELECT * FROM chatbots WHERE id = ${id} LIMIT 1`) as ChatbotRow[]
  return rows[0] ? rowToChatbot(rows[0]) : null
}

export interface ChatbotSettings {
  name: string
  description: string | null
  status: ChatbotStatus
  auth: Record<string, string>
  authorized_users: AuthorizedUser[]
  whitelist_enabled: boolean
  personality_override: string | null
  model_id: string
  fallback_model_id: string | null
  max_nl_iterations: number
  memory_turns: number
  allowed_tools: string[]
  forbidden_tools: string[]
  require_confirm_patterns: string[]
  allowed_origins: string[]
  rate_limit_per_min: number
}

export type CreateChatbotInput = Partial<ChatbotSettings> & {
  name: string
  platform: PlatformName
}

export function webhookUrlFor(id: string): string {
  return `${publicSiteUrl()}/api/chatbots/${id}/webhook`
}

export async function createChatbot(input: CreateChatbotInput): Promise<Chatbot> {
  requireKey()
  const webhook_secret = crypto.randomBytes(32).toString("hex")
  const id = crypto.randomUUID()
  const rows = (await sql`
    INSERT INTO chatbots (
      id, name, description, platform, status, auth_encrypted, webhook_secret,
      authorized_users, whitelist_enabled, personality_override,
      model_id, fallback_model_id, max_nl_iterations, memory_turns,
      allowed_tools, forbidden_tools, require_confirm_patterns, allowed_origins,
      rate_limit_per_min, webhook_url
    ) VALUES (
      ${id}, ${input.name}, ${input.description ?? null}, ${input.platform},
      ${input.status ?? "active"}, ${encryptJson(input.auth ?? {})}, ${webhook_secret},
      ${JSON.stringify(input.authorized_users ?? [])}::jsonb,
      ${input.whitelist_enabled ?? input.platform !== "webchat"},
      ${input.personality_override ?? null},
      ${input.model_id ?? DEFAULT_MODEL},
      ${input.fallback_model_id === undefined ? DEFAULT_FALLBACK_MODEL : input.fallback_model_id},
      ${input.max_nl_iterations ?? 5},
      ${input.memory_turns ?? DEFAULT_MEMORY_TURNS},
      ${JSON.stringify(input.allowed_tools ?? ["*"])}::jsonb,
      ${JSON.stringify(input.forbidden_tools ?? [])}::jsonb,
      ${JSON.stringify(input.require_confirm_patterns ?? DEFAULT_CONFIRM_PATTERNS)}::jsonb,
      ${JSON.stringify(input.allowed_origins ?? [])}::jsonb,
      ${input.rate_limit_per_min ?? 60},
      ${webhookUrlFor(id)}
    )
    RETURNING *
  `) as ChatbotRow[]
  return rowToChatbot(rows[0]!)
}

/**
 * Write a full settings object. Callers merge their patch onto the current
 * bot first (see validation.ts), so nullable fields can be cleared.
 */
export async function saveChatbot(id: string, s: ChatbotSettings): Promise<Chatbot | null> {
  requireKey()
  const rows = (await sql`
    UPDATE chatbots
       SET name = ${s.name},
           description = ${s.description},
           status = ${s.status},
           auth_encrypted = ${encryptJson(s.auth)},
           authorized_users = ${JSON.stringify(s.authorized_users)}::jsonb,
           whitelist_enabled = ${s.whitelist_enabled},
           personality_override = ${s.personality_override},
           model_id = ${s.model_id},
           fallback_model_id = ${s.fallback_model_id},
           max_nl_iterations = ${s.max_nl_iterations},
           memory_turns = ${s.memory_turns},
           allowed_tools = ${JSON.stringify(s.allowed_tools)}::jsonb,
           forbidden_tools = ${JSON.stringify(s.forbidden_tools)}::jsonb,
           require_confirm_patterns = ${JSON.stringify(s.require_confirm_patterns)}::jsonb,
           allowed_origins = ${JSON.stringify(s.allowed_origins)}::jsonb,
           rate_limit_per_min = ${s.rate_limit_per_min},
           updated_at = NOW()
     WHERE id = ${id}
     RETURNING *
  `) as ChatbotRow[]
  return rows[0] ? rowToChatbot(rows[0]) : null
}

export async function deleteChatbot(id: string): Promise<boolean> {
  const rows = (await sql`DELETE FROM chatbots WHERE id = ${id} RETURNING id`) as Array<{ id: string }>
  return rows.length > 0
}

export async function incrementMessageCount(id: string, error?: string | null): Promise<void> {
  if (error) {
    await sql`
      UPDATE chatbots
         SET message_count = message_count + 1,
             error_count = error_count + 1,
             last_message_at = NOW(),
             last_error = ${error.slice(0, 500)},
             last_error_at = NOW()
       WHERE id = ${id}
    `
  } else {
    await sql`
      UPDATE chatbots SET message_count = message_count + 1, last_message_at = NOW() WHERE id = ${id}
    `
  }
}
