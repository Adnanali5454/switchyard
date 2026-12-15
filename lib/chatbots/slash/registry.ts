/**
 * Slash commands: a few built-in shortcuts. Everything else goes to the
 * language layer.
 *
 *   /help, /start  what the bot can do and which tools it sees
 *   /status        counters and the last error
 *   /reset         start a fresh conversation (memory skips older turns)
 */
import { isToolAllowed } from "../allowlist"
import { listMcpTools } from "../mcp-client"
import type { Chatbot, IncomingMessage, RouteResult } from "../types"

export interface SlashContext {
  chatbot: Chatbot
  message: IncomingMessage
  args: string[]
  rest: string
}

export type SlashHandler = (ctx: SlashContext) => Promise<RouteResult>

export interface ParsedSlash {
  command: string
  args: string[]
  rest: string
}

export function parseSlash(text: string): ParsedSlash {
  const trimmed = text.trim()
  const sp = trimmed.indexOf(" ")
  let head = sp === -1 ? trimmed : trimmed.slice(0, sp)
  const rest = sp === -1 ? "" : trimmed.slice(sp + 1).trim()
  const at = head.indexOf("@")
  if (at !== -1) head = head.slice(0, at)
  return {
    command: head.toLowerCase(),
    args: rest.length === 0 ? [] : rest.split(/\s+/),
    rest,
  }
}

const handleHelp: SlashHandler = async ({ chatbot }) => {
  let toolPreview: string
  try {
    const { tools } = await listMcpTools()
    const visible = tools.filter((t) =>
      isToolAllowed(t.name, chatbot.allowed_tools, chatbot.forbidden_tools),
    )
    toolPreview = visible.length
      ? visible
          .slice(0, 12)
          .map((t) => `• \`${t.name}\`: ${truncate(t.description, 80)}`)
          .join("\n")
      : "_No tools are connected yet._"
    if (visible.length > 12) toolPreview += `\n_…and ${visible.length - 12} more._`
  } catch {
    toolPreview = "_Could not load the tool list right now._"
  }

  const reply = [
    `*${chatbot.name}*`,
    "",
    "Ask me anything in plain words and I will use the right tool.",
    "",
    "Commands: /help, /status, /reset (forget this conversation).",
    "Risky actions (delete, send, publish and similar) wait for you to reply YES.",
    "",
    "*Tools I can use:*",
    toolPreview,
  ].join("\n")
  return {
    reply,
    detected_intent: "slash:/help",
    tool_calls: [],
    status: "executed",
    result_summary: "help listed",
  }
}

const handleReset: SlashHandler = async () => ({
  reply: "Done. I have forgotten our earlier messages.",
  detected_intent: "slash:/reset",
  tool_calls: [],
  status: "executed",
  result_summary: "memory reset",
})

const handleStatus: SlashHandler = async ({ chatbot }) => {
  const lines = [
    `*${chatbot.name}*`,
    "",
    `Platform: \`${chatbot.platform}\``,
    `Status: \`${chatbot.status}\``,
    `Model: \`${chatbot.model_id}\``,
    `Messages handled: *${chatbot.message_count}*`,
    `Errors: *${chatbot.error_count}*`,
  ]
  if (chatbot.last_message_at)
    lines.push(`Last message: ${new Date(chatbot.last_message_at).toISOString().slice(0, 16)} UTC`)
  if (chatbot.last_error)
    lines.push(`Last error: _${truncate(chatbot.last_error, 200)}_`)
  return {
    reply: lines.join("\n"),
    detected_intent: "slash:/status",
    tool_calls: [],
    status: "executed",
    result_summary: "status reported",
  }
}

export const handlersByCommand: Record<string, SlashHandler> = {
  "/help": handleHelp,
  "/start": handleHelp,
  "/status": handleStatus,
  "/reset": handleReset,
}

function truncate(s: string, max: number): string {
  if (!s) return ""
  return s.length <= max ? s : s.slice(0, max - 1) + "…"
}
