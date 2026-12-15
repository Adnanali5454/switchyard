import { afterEach, describe, expect, it } from "vitest"

import { McpConnection, parseSseMessages, toolResultToText } from "@/lib/mcp/protocol"

import { type FakeMcp, startFakeMcp } from "../helpers/fake-mcp"

const tools = ["alpha", "beta", "gamma", "delta", "epsilon"].map((name) => ({
  name,
  description: `${name} tool`,
  run: (args: Record<string, unknown>) => ({ text: `${name}:${JSON.stringify(args)}` }),
}))

let server: FakeMcp | null = null
afterEach(async () => {
  await server?.close()
  server = null
})

describe("parseSseMessages", () => {
  it("reads data lines, skips comments and non-JSON events", () => {
    const body = ': ping\n\nevent: message\ndata: {"jsonrpc":"2.0","id":1,"result":{"ok":true}}\n\ndata: not json\n\n'
    expect(parseSseMessages(body)).toEqual([{ jsonrpc: "2.0", id: 1, result: { ok: true } }])
  })
  it("joins multi-line data fields", () => {
    const body = 'data: {"jsonrpc":"2.0",\ndata: "id":2,"result":1}\n\n'
    expect(parseSseMessages(body)).toEqual([{ jsonrpc: "2.0", id: 2, result: 1 }])
  })
})

describe("toolResultToText", () => {
  it("joins text blocks and labels other content", () => {
    expect(
      toolResultToText({ content: [{ type: "text", text: "a" }, { type: "image" }, { type: "text", text: "b" }] }),
    ).toBe("a\n[image content]\nb")
  })
  it("falls back to structuredContent", () => {
    expect(toolResultToText({ content: [], structuredContent: { n: 1 } })).toBe('{"n":1}')
  })
})

describe.each([false, true])("McpConnection (sse=%s)", (sse) => {
  it("initialises, follows pagination and calls tools", async () => {
    server = await startFakeMcp({ tools, sse, pageSize: 2 })
    const conn = new McpConnection({ url: server.url })
    const info = await conn.initialize()
    expect(info.serverInfo?.name).toBe("fake")
    const listed = await conn.listTools()
    expect(listed.map((t) => t.name)).toEqual(["alpha", "beta", "gamma", "delta", "epsilon"])
    const out = await conn.callTool("beta", { q: 1 })
    expect(toolResultToText(out)).toBe('beta:{"q":1}')
    expect(server.methods).toContain("notifications/initialized")
  })

  it("re-initialises once when the server forgets the session", async () => {
    server = await startFakeMcp({ tools, sse })
    const conn = new McpConnection({ url: server.url })
    await conn.listTools()
    server.forgetSessions()
    const out = await conn.callTool("alpha", {})
    expect(toolResultToText(out)).toBe("alpha:{}")
    expect(server.methods.filter((m) => m === "initialize")).toHaveLength(2)
  })
})

describe("McpConnection errors", () => {
  it("sends configured headers", async () => {
    server = await startFakeMcp({ tools, requireHeader: ["Authorization", "Bearer t0ken"] })
    await expect(new McpConnection({ url: server.url }).listTools()).rejects.toThrow(/HTTP 401/)
    const ok = new McpConnection({ url: server.url, headers: { Authorization: "Bearer t0ken" } })
    expect((await ok.listTools()).length).toBe(5)
  })

  it("turns JSON-RPC errors into exceptions", async () => {
    server = await startFakeMcp({ tools })
    await expect(new McpConnection({ url: server.url }).callTool("nope", {})).rejects.toThrow(/unknown tool/)
  })

  it("reports unreachable servers", async () => {
    await expect(new McpConnection({ url: "http://127.0.0.1:1/mcp", timeoutMs: 2000 }).listTools()).rejects.toThrow(
      /cannot reach/,
    )
  })
})
