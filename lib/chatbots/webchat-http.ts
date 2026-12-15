/**
 * Origin checks and CORS headers for the public web chat endpoints.
 * A web chat bot answers only to the origins listed on the bot; an empty
 * list refuses everyone. "*" is allowed but must be set on purpose.
 */
import type { Chatbot } from "./types"

export function originAllowed(chatbot: Pick<Chatbot, "allowed_origins">, origin: string | null): boolean {
  const list = chatbot.allowed_origins
  if (list.length === 0) return false
  if (list.includes("*")) return true
  return Boolean(origin && list.includes(origin.replace(/\/+$/, "")))
}

export function corsHeaders(chatbot: Pick<Chatbot, "allowed_origins">, origin: string | null): Record<string, string> {
  if (!origin || !originAllowed(chatbot, origin)) return {}
  return {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Methods": "POST,OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type,Authorization",
    "Access-Control-Max-Age": "600",
    Vary: "Origin",
  }
}

const HEX = /^#[0-9a-f]{6}$/i

export interface WidgetConfig {
  title: string
  accent: string
  greeting: string
}

export function widgetConfig(chatbot: Pick<Chatbot, "auth" | "name">): WidgetConfig {
  const accent = (chatbot.auth.accent_color ?? "").trim()
  return {
    title: (chatbot.auth.widget_title ?? "").trim().slice(0, 60) || chatbot.name.slice(0, 60),
    accent: HEX.test(accent) ? accent : "#2563eb",
    greeting: (chatbot.auth.greeting ?? "").trim().slice(0, 300),
  }
}
