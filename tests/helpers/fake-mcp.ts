/**
 * A small MCP server over Streamable HTTP for tests. It issues a session id,
 * can answer as JSON or as an event stream, paginates tools/list, and can
 * be told to forget sessions (to test re-initialisation).
 */
import http from "node:http"
import type { AddressInfo } from "node:net"

export interface FakeTool {
  name: string
  description?: string
  run: (args: Record<string, unknown>) => { text: string; isError?: boolean }
}

export interface FakeMcpOptions {
  tools: FakeTool[]
  sse?: boolean
  pageSize?: number
  requireHeader?: [string, string]
}

export interface FakeMcp {
  url: string
  calls: Array<{ name: string; args: unknown }>
  methods: string[]
  forgetSessions(): void
  close(): Promise<void>
}

export async function startFakeMcp(opts: FakeMcpOptions): Promise<FakeMcp> {
  const sessions = new Set<string>()
  const calls: FakeMcp["calls"] = []
  const methods: string[] = []
  let n = 0

  const server = http.createServer((req, res) => {
    let body = ""
    req.on("data", (c) => (body += c))
    req.on("end", () => {
      if (opts.requireHeader) {
        const [name, value] = opts.requireHeader
        if (req.headers[name.toLowerCase()] !== value) {
          res.writeHead(401).end("unauthorized")
          return
        }
      }
      let msg: { id?: number; method: string; params?: any }
      try {
        msg = JSON.parse(body)
      } catch {
        res.writeHead(400).end()
        return
      }
      methods.push(msg.method)
      const sid = req.headers["mcp-session-id"] as string | undefined
      const reply = (result: unknown, headers: Record<string, string> = {}) => {
        const payload = JSON.stringify({ jsonrpc: "2.0", id: msg.id, result })
        if (opts.sse) {
          res.writeHead(200, { "Content-Type": "text/event-stream", ...headers })
          res.end(`: keep-alive\n\nevent: message\ndata: ${payload}\n\n`)
        } else {
          res.writeHead(200, { "Content-Type": "application/json", ...headers })
          res.end(payload)
        }
      }
      if (msg.method === "initialize") {
        const id = `s${++n}`
        sessions.add(id)
        reply({ protocolVersion: "2025-06-18", capabilities: { tools: {} }, serverInfo: { name: "fake", version: "1" } }, { "Mcp-Session-Id": id })
        return
      }
      if (!sid || !sessions.has(sid)) {
        res.writeHead(404).end("unknown session")
        return
      }
      if (msg.method === "notifications/initialized") {
        res.writeHead(202).end()
        return
      }
      if (msg.method === "tools/list") {
        const size = opts.pageSize ?? opts.tools.length
        const start = Number(msg.params?.cursor ?? 0)
        const page = opts.tools.slice(start, start + size).map((t) => ({
          name: t.name,
          description: t.description ?? "",
          inputSchema: { type: "object", properties: {} },
        }))
        const next = start + size < opts.tools.length ? String(start + size) : undefined
        reply({ tools: page, ...(next ? { nextCursor: next } : {}) })
        return
      }
      if (msg.method === "tools/call") {
        const tool = opts.tools.find((t) => t.name === msg.params?.name)
        calls.push({ name: msg.params?.name, args: msg.params?.arguments })
        if (!tool) {
          res.writeHead(200, { "Content-Type": "application/json" })
          res.end(JSON.stringify({ jsonrpc: "2.0", id: msg.id, error: { code: -32602, message: "unknown tool" } }))
          return
        }
        const out = tool.run(msg.params?.arguments ?? {})
        reply({ content: [{ type: "text", text: out.text }], isError: out.isError ?? false })
        return
      }
      res.writeHead(200, { "Content-Type": "application/json" })
      res.end(JSON.stringify({ jsonrpc: "2.0", id: msg.id, error: { code: -32601, message: "method not found" } }))
    })
  })
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve))
  const port = (server.address() as AddressInfo).port
  return {
    url: `http://127.0.0.1:${port}/mcp`,
    calls,
    methods,
    forgetSessions: () => sessions.clear(),
    close: () => new Promise((resolve) => server.close(() => resolve())),
  }
}
