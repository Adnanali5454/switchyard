/**
 * The bots' view of MCP: one combined catalogue of tools from every enabled
 * server (see lib/mcp/servers.ts), and a call function that routes a
 * namespaced tool name back to its server.
 */
import { callTool, getToolCatalogue } from "@/lib/mcp/servers"

export interface BotTool {
  name: string
  description: string
  inputSchema: Record<string, unknown>
}

export async function listMcpTools(): Promise<{ tools: BotTool[]; errors: string[] }> {
  const { tools, errors } = await getToolCatalogue()
  return {
    tools: tools.map((t) => ({ name: t.name, description: t.description, inputSchema: t.inputSchema })),
    errors,
  }
}

export interface McpCallResult {
  ok: boolean
  content?: string
  error?: string
}

export async function callMcpTool(name: string, args: unknown): Promise<McpCallResult> {
  const r = await callTool(name, args)
  return r.ok ? { ok: true, content: r.text } : { ok: false, error: r.error, content: r.text || undefined }
}
