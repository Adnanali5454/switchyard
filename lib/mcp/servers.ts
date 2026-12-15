/**
 * Registered MCP servers. Every enabled server's tools are offered to the
 * bots, namespaced as "<slug>__<tool>" so two servers can both have a
 * "search" tool. Request headers (usually an Authorization bearer token)
 * are encrypted at rest.
 */
import { sql } from "@/lib/db"
import { decryptJson, encryptJson, maskSecrets } from "@/lib/crypto"

import { McpConnection, type McpTool, type McpToolResult, toolResultToText } from "./protocol"

export const TOOL_SEPARATOR = "__"
export const SLUG_PATTERN = /^[a-z][a-z0-9_]{0,23}$/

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
  created_at: string
  updated_at: string
}

interface McpServerRow extends Omit<McpServer, "headers"> {
  headers_encrypted: string
}

function rowToServer(row: McpServerRow): McpServer {
  const { headers_encrypted, ...rest } = row
  return { ...rest, tool_count: Number(rest.tool_count), headers: decryptJson(headers_encrypted) }
}

/** The shape returned to the admin UI: header values masked. */
export function publicServer(s: McpServer): Omit<McpServer, "headers"> & { headers: Record<string, string> } {
  return { ...s, headers: maskSecrets(s.headers) }
}

export async function listServers(): Promise<McpServer[]> {
  const rows = (await sql`SELECT * FROM mcp_servers ORDER BY created_at`) as McpServerRow[]
  return rows.map(rowToServer)
}

export async function getServer(id: string): Promise<McpServer | null> {
  const rows = (await sql`SELECT * FROM mcp_servers WHERE id = ${id}`) as McpServerRow[]
  return rows[0] ? rowToServer(rows[0]) : null
}

export interface ServerInput {
  name: string
  slug: string
  url: string
  headers: Record<string, string>
  enabled: boolean
}

export async function createServer(input: ServerInput): Promise<McpServer> {
  const rows = (await sql`
    INSERT INTO mcp_servers (name, slug, url, headers_encrypted, enabled)
    VALUES (${input.name}, ${input.slug}, ${input.url}, ${encryptJson(input.headers)}, ${input.enabled})
    RETURNING *
  `) as McpServerRow[]
  invalidateToolCache()
  return rowToServer(rows[0]!)
}

export async function updateServer(id: string, input: ServerInput): Promise<McpServer | null> {
  const rows = (await sql`
    UPDATE mcp_servers
       SET name = ${input.name}, slug = ${input.slug}, url = ${input.url},
           headers_encrypted = ${encryptJson(input.headers)}, enabled = ${input.enabled},
           updated_at = NOW()
     WHERE id = ${id}
     RETURNING *
  `) as McpServerRow[]
  invalidateToolCache()
  connections.delete(id)
  return rows[0] ? rowToServer(rows[0]) : null
}

export async function deleteServer(id: string): Promise<boolean> {
  const rows = (await sql`DELETE FROM mcp_servers WHERE id = ${id} RETURNING id`) as Array<{ id: string }>
  invalidateToolCache()
  connections.delete(id)
  return rows.length > 0
}

async function recordHealth(id: string, error: string | null, toolCount?: number): Promise<void> {
  if (error) {
    await sql`UPDATE mcp_servers SET last_error = ${error.slice(0, 500)} WHERE id = ${id}`.catch(() => {})
  } else {
    await sql`
      UPDATE mcp_servers
         SET last_error = NULL, last_ok_at = NOW(),
             tool_count = COALESCE(${toolCount ?? null}::int, tool_count)
       WHERE id = ${id}
    `.catch(() => {})
  }
}

// ------------------------------------------------------------ connections

const connections = new Map<string, { key: string; conn: McpConnection }>()

function connectionFor(server: McpServer): McpConnection {
  const key = `${server.url}|${JSON.stringify(server.headers)}`
  const hit = connections.get(server.id)
  if (hit && hit.key === key) return hit.conn
  const conn = new McpConnection({ url: server.url, headers: server.headers })
  connections.set(server.id, { key, conn })
  return conn
}

// ----------------------------------------------------------------- tools

export interface CatalogueTool {
  /** Namespaced name the model sees: "<slug>__<tool>". */
  name: string
  description: string
  inputSchema: Record<string, unknown>
  serverId: string
  serverSlug: string
  toolName: string
}

const TOOL_CACHE_TTL_MS = 60_000
let toolCache: { at: number; tools: CatalogueTool[]; errors: string[] } | null = null

export function invalidateToolCache(): void {
  toolCache = null
}

function toCatalogue(server: McpServer, tools: McpTool[]): CatalogueTool[] {
  return tools
    .filter((t) => typeof t.name === "string" && t.name.length > 0)
    .map((t) => ({
      name: `${server.slug}${TOOL_SEPARATOR}${t.name}`,
      description: (t.description ?? "").slice(0, 1024) || `${t.name} (from ${server.name})`,
      inputSchema:
        t.inputSchema && typeof t.inputSchema === "object"
          ? t.inputSchema
          : { type: "object", properties: {} },
      serverId: server.id,
      serverSlug: server.slug,
      toolName: t.name,
    }))
}

/** Probe one server: initialise, list tools, record health. */
export async function probeServer(server: McpServer): Promise<{ ok: boolean; tools: CatalogueTool[]; error?: string; serverInfo?: unknown }> {
  const conn = new McpConnection({ url: server.url, headers: server.headers })
  try {
    const info = await conn.initialize()
    const tools = toCatalogue(server, await conn.listTools())
    await recordHealth(server.id, null, tools.length)
    return { ok: true, tools, serverInfo: info.serverInfo }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    await recordHealth(server.id, message)
    return { ok: false, tools: [], error: message }
  }
}

/**
 * Every tool from every enabled server, cached for a minute. A server that
 * is down is skipped (and its error recorded) so one bad server never takes
 * the bots offline.
 */
export async function getToolCatalogue(): Promise<{ tools: CatalogueTool[]; errors: string[] }> {
  if (toolCache && Date.now() - toolCache.at < TOOL_CACHE_TTL_MS) {
    return { tools: toolCache.tools, errors: toolCache.errors }
  }
  const servers = (await listServers()).filter((s) => s.enabled)
  const results = await Promise.all(
    servers.map(async (s) => {
      try {
        const tools = toCatalogue(s, await connectionFor(s).listTools())
        await recordHealth(s.id, null, tools.length)
        return { tools, error: null as string | null }
      } catch (err) {
        connections.delete(s.id)
        const message = err instanceof Error ? err.message : String(err)
        await recordHealth(s.id, message)
        return { tools: [], error: `${s.slug}: ${message}` }
      }
    }),
  )
  const tools = results.flatMap((r) => r.tools)
  const errors = results.map((r) => r.error).filter((e): e is string => Boolean(e))
  toolCache = { at: Date.now(), tools, errors }
  return { tools, errors }
}

export function splitToolName(name: string): { slug: string; tool: string } | null {
  const idx = name.indexOf(TOOL_SEPARATOR)
  if (idx <= 0) return null
  return { slug: name.slice(0, idx), tool: name.slice(idx + TOOL_SEPARATOR.length) }
}

export interface ToolCallOutcome {
  ok: boolean
  text: string
  raw?: McpToolResult
  error?: string
}

/** Call a namespaced tool on the server that owns it. */
export async function callTool(name: string, args: unknown): Promise<ToolCallOutcome> {
  const parts = splitToolName(name)
  if (!parts) return { ok: false, text: "", error: `unknown tool "${name}"` }
  const servers = await listServers()
  const server = servers.find((s) => s.slug === parts.slug && s.enabled)
  if (!server) return { ok: false, text: "", error: `MCP server "${parts.slug}" is not enabled` }
  try {
    const raw = await connectionFor(server).callTool(parts.tool, args)
    const text = toolResultToText(raw)
    if (raw.isError) return { ok: false, text, raw, error: text || "tool reported an error" }
    return { ok: true, text, raw }
  } catch (err) {
    connections.delete(server.id)
    return { ok: false, text: "", error: err instanceof Error ? err.message : String(err) }
  }
}
