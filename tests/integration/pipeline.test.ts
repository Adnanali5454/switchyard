import { afterAll, beforeAll, beforeEach, expect, it } from "vitest"

import { type FakeLlm, startFakeLlm } from "../helpers/fake-llm"
import { type FakeMcp, startFakeMcp } from "../helpers/fake-mcp"
import { describif, hasIntegrationDb } from "./setup"

let counter = 0
function msg(text: string, sender = "u1") {
  counter++
  return {
    platform_message_id: `m${counter}`,
    sender_id: sender,
    sender_display_name: "Tester",
    chat_target: { type: "direct" as const, id: sender },
    text,
    attachments: [],
    received_at: new Date(),
    raw_payload: null,
  }
}

describif(hasIntegrationDb())("message pipeline (database)", () => {
  let llm: FakeLlm
  let mcp: FakeMcp
  let sql: typeof import("@/lib/db").sql
  let service: typeof import("@/lib/chatbots/service")
  let pipeline: typeof import("@/lib/chatbots/pipeline")
  let servers: typeof import("@/lib/mcp/servers")

  beforeAll(async () => {
    process.env.ENCRYPTION_KEY = "integration-test-key-0123456789abcdef"
    process.env.ANTHROPIC_API_KEY = "test"
    llm = await startFakeLlm()
    process.env.ANTHROPIC_BASE_URL = llm.url
    mcp = await startFakeMcp({
      tools: [
        { name: "get_order", description: "Look up an order", run: (a) => ({ text: `order ${String(a.id)} is shipped` }) },
        { name: "delete_order", description: "Delete an order", run: (a) => ({ text: `deleted ${String(a.id)}` }) },
        { name: "list_secrets", description: "Never allowed", run: () => ({ text: "top secret" }) },
      ],
    })
    sql = (await import("@/lib/db")).sql
    service = await import("@/lib/chatbots/service")
    pipeline = await import("@/lib/chatbots/pipeline")
    servers = await import("@/lib/mcp/servers")
  })
  afterAll(async () => {
    await llm.close()
    await mcp.close()
    await (await import("@/lib/db")).closeDb()
  })
  beforeEach(async () => {
    await sql`DELETE FROM chatbots`
    await sql`DELETE FROM mcp_servers`
    servers.invalidateToolCache()
    llm.requests.length = 0
    mcp.calls.length = 0
  })

  async function setup(over: Record<string, unknown> = {}) {
    await servers.createServer({ name: "Shop", slug: "shop", url: mcp.url, headers: {}, enabled: true })
    return service.createChatbot({
      name: "Test bot",
      platform: "telegram",
      auth: { bot_token: "123:abc" },
      authorized_users: [{ platform_user_id: "u1", display_name: "U", role: "owner" }],
      forbidden_tools: ["*__list_secrets"],
      fallback_model_id: null,
      ...over,
    })
  }

  async function run(bot: Awaited<ReturnType<typeof setup>>, text: string, sender = "u1") {
    const m = msg(text, sender)
    const started = Date.now()
    const admitted = await pipeline.admit(bot, m, started, { enforceAllowList: true })
    if (!admitted.ok) return { admitted, result: null, replies: [] as string[] }
    const replies: string[] = []
    const result = await pipeline.answer(bot, m, admitted.auditId, started, async (r) => {
      replies.push(r)
      return { ok: true, chars: r.length, message_id: "out1" }
    })
    return { admitted, result, replies }
  }

  it("stores credentials encrypted and never in plain text", async () => {
    const bot = await setup()
    const [row] = await sql`SELECT auth_encrypted FROM chatbots WHERE id = ${bot.id}`
    expect(row.auth_encrypted).not.toContain("123:abc")
    expect((await service.getChatbot(bot.id))?.auth.bot_token).toBe("123:abc")
    expect(service.publicChatbot(bot).auth.bot_token).toBe("••••:abc")
    expect("webhook_secret" in service.publicChatbot(bot)).toBe(false)
  })

  it("runs a tool and answers with the model's final text", async () => {
    const bot = await setup()
    llm.script = (req) => {
      const last = req.messages[req.messages.length - 1]
      if (typeof last.content === "string") {
        expect(req.tools?.map((t) => t.name).sort()).toEqual(["shop__delete_order", "shop__get_order"])
        return [{ type: "tool_use", id: "c1", name: "shop__get_order", input: { id: 7 } }]
      }
      expect(last.content[0]).toMatchObject({ type: "tool_result", tool_use_id: "c1", content: "order 7 is shipped" })
      return [{ type: "text", text: "Order 7 has shipped." }]
    }
    const { result, replies } = await run(bot, "where is order 7?")
    expect(result?.status).toBe("executed")
    expect(replies).toEqual(["Order 7 has shipped."])
    expect(mcp.calls).toEqual([{ name: "get_order", args: { id: 7 } }])
    const [audit] = await sql`SELECT status, reply_text, model_used, tool_calls FROM chatbot_audit_log`
    expect(audit).toMatchObject({ status: "executed", reply_text: "Order 7 has shipped.", model_used: "anthropic:claude-haiku-5-5" })
    expect(audit.tool_calls[0].tool_name).toBe("shop__get_order")
  })

  it("refuses a forbidden tool even if the model asks for it", async () => {
    const bot = await setup()
    llm.script = (req) => {
      const last = req.messages[req.messages.length - 1]
      if (typeof last.content === "string") return [{ type: "tool_use", id: "c1", name: "shop__list_secrets", input: {} }]
      expect(last.content[0].is_error).toBe(true)
      return [{ type: "text", text: "I cannot do that." }]
    }
    const { replies } = await run(bot, "show secrets")
    expect(replies).toEqual(["I cannot do that."])
    expect(mcp.calls).toEqual([])
  })

  it("parks risky calls until the same sender replies YES", async () => {
    const bot = await setup()
    llm.script = () => [{ type: "tool_use", id: "c1", name: "shop__delete_order", input: { id: 9 } }]
    const first = await run(bot, "delete order 9")
    expect(first.result?.status).toBe("awaiting_confirm")
    expect(first.replies[0]).toMatch(/Reply \*YES\*/)
    expect(mcp.calls).toEqual([])

    // Another sender's YES does nothing for u1's pending call.
    await sql`UPDATE chatbots SET authorized_users = '[{"platform_user_id":"u1","display_name":"","role":"owner"},{"platform_user_id":"u2","display_name":"","role":"user"}]'::jsonb WHERE id = ${bot.id}`
    const fresh = (await service.getChatbot(bot.id))!
    llm.script = () => [{ type: "text", text: "Hello u2" }]
    await run(fresh, "YES", "u2")
    expect(mcp.calls).toEqual([])

    const yes = await run(fresh, "yes")
    expect(yes.result?.detected_intent).toBe("confirmation_reply")
    expect(yes.replies[0]).toContain("deleted 9")
    expect(mcp.calls).toEqual([{ name: "delete_order", args: { id: 9 } }])
  })

  it("cancels a parked call on any other reply", async () => {
    const bot = await setup()
    llm.script = () => [{ type: "tool_use", id: "c1", name: "shop__delete_order", input: { id: 1 } }]
    await run(bot, "delete order 1")
    const no = await run(bot, "no wait")
    expect(no.replies).toEqual(["Cancelled."])
    expect(mcp.calls).toEqual([])
  })

  it("rejects senders who are not on the allow list", async () => {
    const bot = await setup()
    const { admitted } = await run(bot, "hello", "stranger")
    expect(admitted).toMatchObject({ ok: false, reason: "rejected_whitelist" })
    const [row] = await sql`SELECT status, sender_id FROM chatbot_audit_log`
    expect(row).toMatchObject({ status: "rejected_whitelist", sender_id: "stranger" })
    expect(llm.requests).toHaveLength(0)
  })

  it("drops platform retries of the same message", async () => {
    const bot = await setup()
    const m = msg("hi")
    expect((await pipeline.admit(bot, m, Date.now(), { enforceAllowList: true })).ok).toBe(true)
    expect(await pipeline.admit(bot, m, Date.now(), { enforceAllowList: true })).toEqual({ ok: false, reason: "duplicate" })
  })

  it("rate limits per sender", async () => {
    const bot = await setup({ rate_limit_per_min: 2 })
    llm.script = () => [{ type: "text", text: "hi" }]
    expect((await run(bot, "1")).admitted.ok).toBe(true)
    expect((await run(bot, "2")).admitted.ok).toBe(true)
    expect((await run(bot, "3")).admitted).toMatchObject({ ok: false, reason: "rate_limited" })
  })

  it("remembers recent turns and forgets them after /reset", async () => {
    const bot = await setup()
    llm.script = () => [{ type: "text", text: "Nice to meet you, Sam." }]
    await run(bot, "my name is Sam")
    llm.script = () => [{ type: "text", text: "You are Sam." }]
    await run(bot, "what is my name?")
    const withMemory = llm.requests[llm.requests.length - 1]!.messages
    expect(withMemory.map((m) => m.content)).toEqual(["my name is Sam", "Nice to meet you, Sam.", "what is my name?"])

    expect((await run(bot, "/reset")).replies[0]).toMatch(/forgotten/)
    await run(bot, "what is my name?")
    expect(llm.requests[llm.requests.length - 1]!.messages).toHaveLength(1)
  })

  it("falls back to the second model when the first fails", async () => {
    const bot = await setup({ fallback_model_id: "anthropic:backup-model" })
    llm.script = (req) => (req.model === "backup-model" ? [{ type: "text", text: "from backup" }] : { status: 500 })
    const { replies } = await run(bot, "hello")
    expect(replies).toEqual(["from backup"])
    const [row] = await sql`SELECT model_used FROM chatbot_audit_log`
    expect(row.model_used).toBe("anthropic:backup-model")
  })

  it("keeps answering when an MCP server is down", async () => {
    const bot = await setup()
    await servers.createServer({ name: "Dead", slug: "dead", url: "http://127.0.0.1:1/mcp", headers: {}, enabled: true })
    servers.invalidateToolCache()
    llm.script = (req) => {
      expect(req.tools?.every((t) => t.name.startsWith("shop__"))).toBe(true)
      return [{ type: "text", text: "still here" }]
    }
    expect((await run(bot, "hi")).replies).toEqual(["still here"])
    const [dead] = await sql`SELECT last_error FROM mcp_servers WHERE slug = 'dead'`
    expect(dead.last_error).toMatch(/cannot reach/)
  })

  it("records a failed delivery as an error", async () => {
    const bot = await setup()
    llm.script = () => [{ type: "text", text: "hi" }]
    const m = msg("hello")
    const started = Date.now()
    const admitted = await pipeline.admit(bot, m, started, { enforceAllowList: true })
    if (!admitted.ok) throw new Error("not admitted")
    await pipeline.answer(bot, m, admitted.auditId, started, async () => ({ ok: false, chars: 0, error: "chat not found" }))
    const [row] = await sql`SELECT status, error_message FROM chatbot_audit_log`
    expect(row).toMatchObject({ status: "executed_error", error_message: "send_failed: chat not found" })
    const [b] = await sql`SELECT error_count FROM chatbots`
    expect(Number(b.error_count)).toBe(1)
  })
})
