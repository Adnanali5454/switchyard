// Shapes returned by the admin API (credentials already masked).
export type Platform = "telegram" | "slack" | "discord" | "whatsapp" | "webchat" | "sms"

export interface AuthorizedUser {
  platform_user_id: string
  display_name: string
  role: "owner" | "admin" | "user" | "readonly"
}

export interface Bot {
  id: string
  name: string
  description: string | null
  platform: Platform
  status: "active" | "paused" | "disabled"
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
  webhook_url: string | null
  message_count: number
  error_count: number
  last_message_at: string | null
  last_error: string | null
  last_error_at: string | null
  created_at: string
}

export interface TemplateField {
  key: string
  label: string
  type: "text" | "password" | "select" | "textarea"
  required: boolean
  placeholder?: string
  helpText?: string
}

export interface Template {
  platform: Platform
  label: string
  icon: string
  color: string
  description: string
  fields: TemplateField[]
}

export interface McpServer {
  id: string
  name: string
  slug: string
  url: string
  headers: Record<string, string>
  enabled: boolean
  tool_count: number
  last_ok_at: string | null
  last_error: string | null
}

export interface ActivityRow {
  id: string
  received_at: string
  sender_id: string | null
  sender_display_name: string | null
  raw_text: string | null
  detected_intent: string | null
  tool_calls: Array<{ tool_name: string; status: string; latency_ms: number; args?: unknown; result?: unknown }> | null
  status: string
  result_summary: string | null
  error_message: string | null
  reply_text: string | null
  model_used: string | null
  total_latency_ms: number | null
}

export const PLATFORM_LABEL: Record<Platform, string> = {
  telegram: "Telegram",
  slack: "Slack",
  discord: "Discord",
  whatsapp: "WhatsApp",
  webchat: "Web chat",
  sms: "SMS",
}

/** "one per line" text <-> string[] */
export function linesToList(text: string): string[] {
  return text
    .split(/[\n,]/)
    .map((s) => s.trim())
    .filter(Boolean)
}

export const STATUS_TONE: Record<Bot["status"], string> = {
  active: "bg-emerald-500",
  paused: "bg-amber-500",
  disabled: "bg-zinc-400",
}
