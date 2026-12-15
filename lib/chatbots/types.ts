/**
 * Shared types for the multi-platform chatbot framework.
 * Adapter-specific shapes live in lib/chatbots/platforms/types.ts.
 */

export type PlatformName =
  | "telegram"
  | "slack"
  | "discord"
  | "whatsapp"
  | "webchat"
  | "sms"

export type ChatbotStatus = "active" | "paused" | "disabled"

export interface AuthorizedUser {
  platform_user_id: string
  display_name: string
  role: "owner" | "admin" | "user" | "readonly"
}

export interface Chatbot {
  id: string
  name: string
  description: string | null
  platform: PlatformName
  status: ChatbotStatus
  /** Decrypted at read time via service.ts. Plaintext credentials. */
  auth: Record<string, string>
  webhook_secret: string
  authorized_users: AuthorizedUser[]
  whitelist_enabled: boolean
  personality_override: string | null
  model_id: string
  fallback_model_id: string | null
  max_nl_iterations: number
  /** How many earlier exchanges with the same sender the model sees. */
  memory_turns: number
  allowed_tools: string[]
  forbidden_tools: string[]
  require_confirm_patterns: string[]
  /** Web chat only: sites allowed to embed the widget. */
  allowed_origins: string[]
  rate_limit_per_min: number
  webhook_url: string | null
  message_count: number
  error_count: number
  last_message_at: string | null
  last_error: string | null
  last_error_at: string | null
  created_at: string
  updated_at: string
}

export interface ChatTarget {
  type: "direct" | "channel" | "thread"
  id: string
  thread_id?: string
}

export interface Attachment {
  type: "image" | "audio" | "video" | "file"
  url: string
  mime_type?: string
  filename?: string
  size_bytes?: number
}

export interface IncomingMessage {
  platform_message_id: string
  sender_id: string
  sender_display_name: string | null
  chat_target: ChatTarget
  text: string
  attachments: Attachment[]
  received_at: Date
  raw_payload: unknown
}

export interface OutgoingMessage {
  text: string
  reply_to_message_id?: string
  attachments?: Attachment[]
}

export type VerifyReason =
  | "bad_signature"
  | "bad_secret"
  | "stale_timestamp"
  | "malformed"
  | "unsupported_event"

export type VerifyResult = { ok: true } | { ok: false; reason: VerifyReason }

export interface SendResult {
  ok: boolean
  message_id?: string
  chars_sent?: number
  error?: string
}

export interface ToolCallLog {
  tool_name: string
  args: unknown
  status: "success" | "error"
  latency_ms: number
  result?: unknown
}

export type AuditStatus =
  | "received"
  | "executed"
  | "executed_error"
  | "rejected_auth"
  | "rejected_whitelist"
  | "rate_limited"
  | "awaiting_confirm"

export interface RouteResult {
  reply: string
  detected_intent: string
  tool_calls: ToolCallLog[]
  status: AuditStatus
  result_summary?: string
  error_message?: string
  /** Which model produced the reply (primary or fallback). */
  model_used?: string
}
