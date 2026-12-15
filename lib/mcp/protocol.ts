/**
 * Model Context Protocol client over Streamable HTTP.
 *
 * One McpConnection talks to one server URL:
 *   1. initialize           (POST, returns server info; may set Mcp-Session-Id)
 *   2. notifications/initialized
 *   3. tools/list           (follows nextCursor pagination)
 *   4. tools/call
 *
 * A server may answer a POST with plain JSON or with a text/event-stream;
 * both are handled. If the server forgets the session (HTTP 404 while a
 * session id is set) the connection re-initialises once and retries.
 */

export const PROTOCOL_VERSION = "2025-06-18"
const CLIENT_INFO = { name: "switchyard", version: "1.0.0" }

export interface McpTool {
  name: string
  description?: string
  inputSchema?: Record<string, unknown>
}

export interface McpToolResult {
  content?: Array<{ type: string; text?: string; [k: string]: unknown }>
  structuredContent?: unknown
  isError?: boolean
}

interface JsonRpcMessage {
  jsonrpc: "2.0"
  id?: number | string
  method?: string
  result?: unknown
  error?: { code: number; message: string; data?: unknown }
}

export class McpError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message)
    this.name = "McpError"
  }
}

/** Parse a text/event-stream body and return every JSON-RPC message in it. */
export function parseSseMessages(body: string): JsonRpcMessage[] {
  const out: JsonRpcMessage[] = []
  for (const event of body.split(/\r?\n\r?\n/)) {
    const data = event
      .split(/\r?\n/)
      .filter((l) => l.startsWith("data:"))
      .map((l) => l.slice(5).replace(/^ /, ""))
      .join("\n")
    if (!data) continue
    try {
      const parsed = JSON.parse(data) as JsonRpcMessage | JsonRpcMessage[]
      if (Array.isArray(parsed)) out.push(...parsed)
      else out.push(parsed)
    } catch {
      // Ignore keep-alives and non-JSON events.
    }
  }
  return out
}

export interface ConnectionOptions {
  url: string
  headers?: Record<string, string>
  timeoutMs?: number
  fetchImpl?: typeof fetch
}

export class McpConnection {
  private sessionId: string | null = null
  private initialized = false
  private nextId = 1
  private readonly fetchImpl: typeof fetch

  constructor(private readonly opts: ConnectionOptions) {
    this.fetchImpl = opts.fetchImpl ?? fetch
  }

  private async post(
    payload: JsonRpcMessage,
    timeoutMs: number,
  ): Promise<{ status: number; messages: JsonRpcMessage[] }> {
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
      ...(this.opts.headers ?? {}),
    }
    if (this.sessionId) headers["Mcp-Session-Id"] = this.sessionId
    if (this.initialized) headers["MCP-Protocol-Version"] = PROTOCOL_VERSION
    let res: Response
    try {
      res = await this.fetchImpl(this.opts.url, {
        method: "POST",
        headers,
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(timeoutMs),
      })
    } catch (err) {
      throw new McpError(`cannot reach MCP server: ${err instanceof Error ? err.message : String(err)}`)
    }
    const sid = res.headers.get("mcp-session-id")
    if (sid) this.sessionId = sid
    const body = await res.text()
    if (!res.ok && res.status !== 202) {
      throw new McpError(`MCP server returned HTTP ${res.status}: ${body.slice(0, 200)}`, res.status)
    }
    if (!body.trim()) return { status: res.status, messages: [] }
    const type = res.headers.get("content-type") ?? ""
    if (type.includes("text/event-stream")) {
      return { status: res.status, messages: parseSseMessages(body) }
    }
    try {
      const parsed = JSON.parse(body) as JsonRpcMessage | JsonRpcMessage[]
      return { status: res.status, messages: Array.isArray(parsed) ? parsed : [parsed] }
    } catch {
      throw new McpError("MCP server returned a body that is neither JSON nor an event stream")
    }
  }

  private async request<T>(method: string, params: unknown, timeoutMs: number): Promise<T> {
    const id = this.nextId++
    const { messages } = await this.post({ jsonrpc: "2.0", id, method, ...(params !== undefined ? { params } : {}) } as JsonRpcMessage, timeoutMs)
    const reply = messages.find((m) => m.id === id) ?? messages.find((m) => m.result !== undefined || m.error)
    if (!reply) throw new McpError(`no response to ${method}`)
    if (reply.error) throw new McpError(`${method} failed: ${reply.error.message}`)
    return reply.result as T
  }

  async initialize(): Promise<{ serverInfo?: { name?: string; version?: string } }> {
    this.sessionId = null
    this.initialized = false
    const result = await this.request<{ serverInfo?: { name?: string; version?: string } }>(
      "initialize",
      { protocolVersion: PROTOCOL_VERSION, capabilities: {}, clientInfo: CLIENT_INFO },
      this.opts.timeoutMs ?? 15_000,
    )
    this.initialized = true
    await this.post({ jsonrpc: "2.0", method: "notifications/initialized" }, 10_000).catch(() => {})
    return result
  }

  private async call<T>(method: string, params: unknown, timeoutMs: number): Promise<T> {
    if (!this.initialized) await this.initialize()
    try {
      return await this.request<T>(method, params, timeoutMs)
    } catch (err) {
      // Session expired on the server: start a new one and retry once.
      if (err instanceof McpError && err.status === 404 && this.sessionId) {
        await this.initialize()
        return this.request<T>(method, params, timeoutMs)
      }
      throw err
    }
  }

  async listTools(maxPages = 10): Promise<McpTool[]> {
    const tools: McpTool[] = []
    let cursor: string | undefined
    for (let page = 0; page < maxPages; page++) {
      const result = await this.call<{ tools?: McpTool[]; nextCursor?: string }>(
        "tools/list",
        cursor ? { cursor } : {},
        this.opts.timeoutMs ?? 15_000,
      )
      tools.push(...(result.tools ?? []))
      if (!result.nextCursor) break
      cursor = result.nextCursor
    }
    return tools
  }

  async callTool(name: string, args: unknown, timeoutMs = 60_000): Promise<McpToolResult> {
    return this.call<McpToolResult>(
      "tools/call",
      { name, arguments: args && typeof args === "object" ? args : {} },
      timeoutMs,
    )
  }
}

/** Flatten an MCP tool result into text a model (and a human) can read. */
export function toolResultToText(result: McpToolResult): string {
  const parts: string[] = []
  for (const block of result.content ?? []) {
    if (block.type === "text" && typeof block.text === "string") parts.push(block.text)
    else if (block.type === "resource" && block.resource && typeof block.resource === "object") {
      const r = block.resource as { text?: string; uri?: string }
      parts.push(r.text ?? `[resource ${r.uri ?? ""}]`)
    } else parts.push(`[${block.type} content]`)
  }
  if (parts.length === 0 && result.structuredContent !== undefined) {
    parts.push(JSON.stringify(result.structuredContent))
  }
  return parts.join("\n")
}
