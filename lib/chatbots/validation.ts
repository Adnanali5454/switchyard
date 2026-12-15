/**
 * Input validation for the admin API. Bodies are parsed with zod, then
 * merged onto the current bot so a PATCH can clear nullable fields and so
 * masked credentials ("••••abcd") keep their stored value.
 */
import { z } from "zod"

import { mergeSecrets } from "@/lib/crypto"
import { parseModelId } from "@/lib/llm"

import { MAX_MEMORY_TURNS } from "./defaults"
import type { ChatbotSettings } from "./service"
import type { Chatbot } from "./types"

export const PLATFORMS = ["telegram", "slack", "discord", "whatsapp", "webchat", "sms"] as const

const modelId = z
  .string()
  .trim()
  .min(3)
  .max(200)
  .refine((v) => {
    try {
      parseModelId(v)
      return true
    } catch {
      return false
    }
  }, "Use provider:model, where provider is anthropic, openai, openrouter or ollama")

const pattern = z.string().trim().min(1).max(200)
const patterns = z.array(pattern).max(100)

const origin = z
  .string()
  .trim()
  .refine((v) => v === "*" || /^https?:\/\/[^/\s]+$/i.test(v), "Origins look like https://example.com (no path)")

const authorizedUser = z.object({
  platform_user_id: z.string().trim().min(1).max(200),
  display_name: z.string().trim().max(120).default(""),
  role: z.enum(["owner", "admin", "user", "readonly"]).default("user"),
})

const settingsShape = {
  name: z.string().trim().min(1).max(120),
  description: z.string().trim().max(500).nullable(),
  status: z.enum(["active", "paused", "disabled"]),
  auth: z.record(z.string(), z.string().max(4000)),
  authorized_users: z.array(authorizedUser).max(500),
  whitelist_enabled: z.boolean(),
  personality_override: z.string().max(20_000).nullable(),
  model_id: modelId,
  fallback_model_id: modelId.nullable(),
  max_nl_iterations: z.number().int().min(1).max(20),
  memory_turns: z.number().int().min(0).max(MAX_MEMORY_TURNS),
  allowed_tools: patterns,
  forbidden_tools: patterns,
  require_confirm_patterns: patterns,
  allowed_origins: z.array(origin).max(50),
  rate_limit_per_min: z.number().int().min(1).max(1000),
}

export const CreateBody = z
  .object({
    ...settingsShape,
    platform: z.enum(PLATFORMS),
    auto_register_webhook: z.boolean().optional(),
  })
  .partial()
  .required({ name: true, platform: true })

export const PatchBody = z.object(settingsShape).partial().strict()

export type CreateBodyInput = z.infer<typeof CreateBody>
export type PatchBodyInput = z.infer<typeof PatchBody>

/** Empty strings in optional text fields mean "none". */
function blankToNull(v: string | null | undefined): string | null | undefined {
  if (v === undefined) return undefined
  if (v === null) return null
  return v.trim() === "" ? null : v
}

export function mergePatch(current: Chatbot, patch: PatchBodyInput): ChatbotSettings {
  const description = blankToNull(patch.description)
  const personality = blankToNull(patch.personality_override)
  return {
    name: patch.name ?? current.name,
    description: description === undefined ? current.description : description,
    status: patch.status ?? current.status,
    auth: patch.auth ? mergeSecrets(current.auth, patch.auth) : current.auth,
    authorized_users: patch.authorized_users ?? current.authorized_users,
    whitelist_enabled: patch.whitelist_enabled ?? current.whitelist_enabled,
    personality_override: personality === undefined ? current.personality_override : personality,
    model_id: patch.model_id ?? current.model_id,
    fallback_model_id:
      patch.fallback_model_id === undefined ? current.fallback_model_id : patch.fallback_model_id,
    max_nl_iterations: patch.max_nl_iterations ?? current.max_nl_iterations,
    memory_turns: patch.memory_turns ?? current.memory_turns,
    allowed_tools: patch.allowed_tools ?? current.allowed_tools,
    forbidden_tools: patch.forbidden_tools ?? current.forbidden_tools,
    require_confirm_patterns: patch.require_confirm_patterns ?? current.require_confirm_patterns,
    allowed_origins: patch.allowed_origins ?? current.allowed_origins,
    rate_limit_per_min: patch.rate_limit_per_min ?? current.rate_limit_per_min,
  }
}

/**
 * Web chat is public, so it needs at least one allowed origin. (Other
 * platforms may start with an empty allow list: the first rejected message
 * shows the sender id in the activity log, ready to add.)
 */
export function crossFieldError(platform: string, s: Pick<ChatbotSettings, "allowed_origins">): string | null {
  if (platform === "webchat" && s.allowed_origins.length === 0) {
    return "Web chat bots need at least one allowed origin (the site that embeds the widget)."
  }
  return null
}

export function issuesOf(err: z.ZodError): Array<{ path: string; message: string }> {
  return err.issues.map((i) => ({ path: i.path.join("."), message: i.message }))
}

export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
export function isUuid(v: string): boolean {
  return UUID_RE.test(v)
}
