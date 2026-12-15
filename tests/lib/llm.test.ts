import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import {
  generateText,
  generateTextWithFallback,
  parseModelId,
  toAnthropicMessages,
  toOpenAiMessages,
  type TextMessage,
} from "@/lib/llm"

const history: TextMessage[] = [
  { role: "user", content: "find order 7" },
  {
    role: "assistant",
    content: [
      { type: "text", text: "Looking." },
      { type: "tool_use", id: "t1", name: "shop__get_order", input: { id: 7 } },
    ],
  },
  { role: "user", content: [{ type: "tool_result", toolUseId: "t1", content: "{\"id\":7}", isError: false }] },
]

function mockFetch(handler: (url: string, body: any, headers: Record<string, string>) => unknown, status = 200) {
  const fn = vi.fn(async (url: string, init: RequestInit) => {
    const body = JSON.parse(String(init.body))
    const out = handler(url, body, init.headers as Record<string, string>)
    return new Response(JSON.stringify(out), { status })
  })
  vi.stubGlobal("fetch", fn)
  return fn
}

describe("parseModelId", () => {
  it("splits provider and model, keeping slashes and colons in the model", () => {
    expect(parseModelId("openrouter:meta/llama:free")).toEqual({ provider: "openrouter", model: "meta/llama:free" })
  })
  it("rejects unknown providers and malformed ids", () => {
    expect(() => parseModelId("gpt-4")).toThrow()
    expect(() => parseModelId("acme:model")).toThrow(/unknown provider/)
    expect(() => parseModelId("openai:")).toThrow()
  })
})

describe("message translation", () => {
  it("maps tool results to Anthropic tool_result blocks", () => {
    const out = toAnthropicMessages(history) as any[]
    expect(out[2].content[0]).toEqual({ type: "tool_result", tool_use_id: "t1", content: "{\"id\":7}" })
    expect(out[1].content[1]).toMatchObject({ type: "tool_use", id: "t1" })
  })
  it("maps the same history to OpenAI messages", () => {
    const out = toOpenAiMessages("sys", history) as any[]
    expect(out[0]).toEqual({ role: "system", content: "sys" })
    expect(out[2]).toMatchObject({
      role: "assistant",
      content: "Looking.",
      tool_calls: [{ id: "t1", type: "function", function: { name: "shop__get_order", arguments: "{\"id\":7}" } }],
    })
    expect(out[3]).toEqual({ role: "tool", tool_call_id: "t1", content: "{\"id\":7}" })
  })
})

describe("generateText", () => {
  beforeEach(() => {
    process.env.ANTHROPIC_API_KEY = "test-key"
    process.env.OPENAI_API_KEY = "test-key"
    delete process.env.ANTHROPIC_BASE_URL
    delete process.env.OPENAI_BASE_URL
  })
  afterEach(() => vi.unstubAllGlobals())

  it("calls Anthropic and returns text plus tool calls", async () => {
    const fetchMock = mockFetch((url, body, headers) => {
      expect(url).toBe("https://api.anthropic.com/v1/messages")
      expect(headers["x-api-key"]).toBe("test-key")
      expect(body.tools[0]).toEqual({ name: "a__b", description: "d", input_schema: { type: "object" } })
      expect(body.system).toBe("sys")
      return {
        model: "claude-x",
        content: [
          { type: "text", text: "Checking" },
          { type: "tool_use", id: "c1", name: "a__b", input: { q: 1 } },
        ],
        usage: { input_tokens: 5, output_tokens: 3 },
      }
    })
    const r = await generateText({
      model: "anthropic:claude-x",
      system: "sys",
      messages: [{ role: "user", content: "hi" }],
      tools: [{ name: "a__b", description: "d", inputSchema: { type: "object" } }],
    })
    expect(fetchMock).toHaveBeenCalledOnce()
    expect(r).toMatchObject({ text: "Checking", toolCalls: [{ id: "c1", name: "a__b", input: { q: 1 } }] })
    expect(r.usage).toEqual({ inputTokens: 5, outputTokens: 3 })
  })

  it("calls an OpenAI-compatible endpoint and parses tool arguments", async () => {
    process.env.OPENAI_BASE_URL = "https://llm.example.test/v1/"
    mockFetch((url, body, headers) => {
      expect(url).toBe("https://llm.example.test/v1/chat/completions")
      expect(headers.Authorization).toBe("Bearer test-key")
      expect(body.tool_choice).toBe("auto")
      return {
        choices: [
          { message: { content: null, tool_calls: [{ id: "x", function: { name: "s__t", arguments: "{\"a\":2}" } }] } },
        ],
      }
    })
    const r = await generateText({
      model: "openai:gpt-test",
      messages: [{ role: "user", content: "hi" }],
      tools: [{ name: "s__t", description: "", inputSchema: {} }],
    })
    expect(r.toolCalls).toEqual([{ id: "x", name: "s__t", input: { a: 2 } }])
    expect(r.text).toBe("")
  })

  it("keeps malformed tool arguments instead of throwing", async () => {
    mockFetch(() => ({ choices: [{ message: { tool_calls: [{ id: "x", function: { name: "s__t", arguments: "{oops" } }] } }] }))
    const r = await generateText({ model: "openai:m", messages: [{ role: "user", content: "hi" }] })
    expect(r.toolCalls[0]!.input).toEqual({ _raw: "{oops" })
  })

  it("sends no key to Ollama", async () => {
    mockFetch((url, _b, headers) => {
      expect(url).toBe("http://localhost:11434/v1/chat/completions")
      expect(headers.Authorization).toBeUndefined()
      return { choices: [{ message: { content: "local" } }] }
    })
    const r = await generateText({ model: "ollama:llama3.1", messages: [{ role: "user", content: "hi" }] })
    expect(r.text).toBe("local")
  })

  it("refuses a provider without credentials", async () => {
    delete process.env.ANTHROPIC_API_KEY
    await expect(generateText({ model: "anthropic:m", messages: [] })).rejects.toThrow(/not configured/)
  })

  it("surfaces HTTP errors with the status", async () => {
    mockFetch(() => ({ error: "overloaded" }), 529)
    await expect(generateText({ model: "anthropic:m", messages: [] })).rejects.toMatchObject({ status: 529 })
  })

  it("falls back to the second model once", async () => {
    let calls = 0
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url: string, init: RequestInit) => {
        calls++
        const body = JSON.parse(String(init.body))
        if (body.model === "primary") return new Response("down", { status: 500 })
        return new Response(JSON.stringify({ content: [{ type: "text", text: "from fallback" }] }))
      }),
    )
    const r = await generateTextWithFallback(
      { model: "anthropic:primary", messages: [{ role: "user", content: "x" }] },
      "anthropic:backup",
    )
    expect(r).toMatchObject({ text: "from fallback", usedFallback: true })
    expect(calls).toBe(2)
  })

  it("rethrows when there is no fallback", async () => {
    mockFetch(() => ({}), 500)
    await expect(
      generateTextWithFallback({ model: "anthropic:primary", messages: [] }, null),
    ).rejects.toThrow(/HTTP 500/)
  })
})
