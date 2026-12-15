import { beforeEach, describe, expect, it } from "vitest"

import { parseWebchatMessage } from "@/lib/chatbots/platforms/webchat"
import type { Chatbot } from "@/lib/chatbots/types"
import { CreateBody, crossFieldError, isUuid, mergePatch, PatchBody } from "@/lib/chatbots/validation"
import { corsHeaders, originAllowed, widgetConfig } from "@/lib/chatbots/webchat-http"
import { widgetSource } from "@/lib/chatbots/webchat-widget"

function bot(over: Partial<Chatbot> = {}): Chatbot {
  return {
    id: "00000000-0000-4000-8000-000000000001",
    name: "Ops",
    description: "desc",
    platform: "telegram",
    status: "active",
    auth: { bot_token: "real-token" },
    webhook_secret: "s",
    authorized_users: [],
    whitelist_enabled: true,
    personality_override: "be brief",
    model_id: "anthropic:claude-haiku-5-5",
    fallback_model_id: "anthropic:claude-sonnet-5-5",
    max_nl_iterations: 5,
    memory_turns: 6,
    allowed_tools: ["*"],
    forbidden_tools: [],
    require_confirm_patterns: [],
    allowed_origins: [],
    rate_limit_per_min: 60,
    webhook_url: null,
    message_count: 0,
    error_count: 0,
    last_message_at: null,
    last_error: null,
    last_error_at: null,
    created_at: "",
    updated_at: "",
    ...over,
  }
}

describe("CreateBody / PatchBody", () => {
  it("needs a name and a known platform", () => {
    expect(CreateBody.safeParse({ name: "x", platform: "telegram" }).success).toBe(true)
    expect(CreateBody.safeParse({ platform: "telegram" }).success).toBe(false)
    expect(CreateBody.safeParse({ name: "x", platform: "fax" }).success).toBe(false)
  })
  it("validates model ids", () => {
    expect(PatchBody.safeParse({ model_id: "openai:gpt-test" }).success).toBe(true)
    expect(PatchBody.safeParse({ model_id: "gpt-test" }).success).toBe(false)
    expect(PatchBody.safeParse({ fallback_model_id: null }).success).toBe(true)
  })
  it("validates origins and numeric ranges", () => {
    expect(PatchBody.safeParse({ allowed_origins: ["https://a.example.com"] }).success).toBe(true)
    expect(PatchBody.safeParse({ allowed_origins: ["https://a.example.com/path"] }).success).toBe(false)
    expect(PatchBody.safeParse({ memory_turns: 21 }).success).toBe(false)
    expect(PatchBody.safeParse({ rate_limit_per_min: 0 }).success).toBe(false)
  })
  it("rejects unknown fields on PATCH", () => {
    expect(PatchBody.safeParse({ webhook_secret: "x" }).success).toBe(false)
  })
})

describe("mergePatch", () => {
  it("can clear nullable fields", () => {
    const next = mergePatch(bot(), { description: "", personality_override: "  ", fallback_model_id: null })
    expect(next.description).toBeNull()
    expect(next.personality_override).toBeNull()
    expect(next.fallback_model_id).toBeNull()
  })
  it("keeps masked credentials and leaves untouched fields alone", () => {
    const next = mergePatch(bot(), { auth: { bot_token: "••••oken", bot_username: "helper_bot" } })
    expect(next.auth).toEqual({ bot_token: "real-token", bot_username: "helper_bot" })
    expect(next.model_id).toBe("anthropic:claude-haiku-5-5")
  })
})

describe("crossFieldError", () => {
  it("needs origins for web chat only", () => {
    expect(crossFieldError("webchat", { allowed_origins: [] })).toMatch(/origin/)
    expect(crossFieldError("webchat", { allowed_origins: ["https://a.example.com"] })).toBeNull()
    expect(crossFieldError("telegram", { allowed_origins: [] })).toBeNull()
  })
})

describe("isUuid", () => {
  it("accepts UUIDs only", () => {
    expect(isUuid("00000000-0000-4000-8000-000000000001")).toBe(true)
    expect(isUuid("1; DROP TABLE")).toBe(false)
  })
})

describe("web chat origins", () => {
  it("refuses everyone when no origin is listed", () => {
    expect(originAllowed({ allowed_origins: [] }, "https://a.example.com")).toBe(false)
  })
  it("matches exact origins, ignoring a trailing slash", () => {
    const b = { allowed_origins: ["https://a.example.com"] }
    expect(originAllowed(b, "https://a.example.com/")).toBe(true)
    expect(originAllowed(b, "https://evil.example.com")).toBe(false)
    expect(originAllowed(b, null)).toBe(false)
  })
  it("allows any origin only with an explicit *", () => {
    expect(originAllowed({ allowed_origins: ["*"] }, "https://x.example.com")).toBe(true)
  })
  it("sends CORS headers only to allowed origins", () => {
    const b = { allowed_origins: ["https://a.example.com"] }
    expect(corsHeaders(b, "https://a.example.com")["Access-Control-Allow-Origin"]).toBe("https://a.example.com")
    expect(corsHeaders(b, "https://b.example.com")).toEqual({})
  })
})

describe("web chat messages and widget", () => {
  beforeEach(() => {
    delete process.env.NEXT_PUBLIC_APP_URL
  })
  it("takes the sender from the verified session, never from the body", () => {
    const m = parseWebchatMessage(JSON.stringify({ text: "hi", session_id: "someone-else" }), "abc")
    expect(m?.sender_id).toBe("web:abc")
    expect(m?.text).toBe("hi")
  })
  it("rejects empty, oversized or malformed bodies", () => {
    expect(parseWebchatMessage("{}", "a")).toBeNull()
    expect(parseWebchatMessage("nope", "a")).toBeNull()
    expect(parseWebchatMessage(JSON.stringify({ text: "x".repeat(4001) }), "a")).toBeNull()
  })
  it("sanitises widget settings", () => {
    const cfg = widgetConfig({ name: "Help", auth: { accent_color: "red;}", widget_title: "" } })
    expect(cfg).toEqual({ title: "Help", accent: "#2563eb", greeting: "" })
    expect(widgetConfig({ name: "x", auth: { accent_color: "#AABBCC" } }).accent).toBe("#AABBCC")
  })
  it("escapes values interpolated into the widget script", () => {
    const src = widgetSource("00000000-0000-4000-8000-000000000001", "https://chat.example.com", {
      title: "</script><script>alert(1)</script>",
      accent: "#2563eb",
      greeting: "hi",
    })
    expect(src).toContain('"title":"</script><script>alert(1)</script>"')
    expect(src).not.toContain("innerHTML")
    expect(() => new Function(src)).not.toThrow()
  })
})
