/**
 * Generic chatbot router — platform-agnostic.
 *
 *   1. Pending confirmation? YES → execute the deferred tool; else → cancel.
 *   2. Slash command? Resolve via slash registry.
 *   3. Otherwise: NL layer.
 */
import { isToolAllowed } from "./allowlist"
import {
  consumeConfirmation,
  getActiveConfirmation,
} from "./confirmation"
import { callMcpTool } from "./mcp-client"
import { handleNaturalLanguage } from "./nl"
import { handlersByCommand, parseSlash } from "./slash/registry"
import type {
  Chatbot,
  IncomingMessage,
  RouteResult,
  ToolCallLog,
} from "./types"

export async function route(
  chatbot: Chatbot,
  message: IncomingMessage,
): Promise<RouteResult> {
  const text = message.text.trim()

  // 1. Pending confirmation takes precedence.
  const pending = await getActiveConfirmation(chatbot.id, message.sender_id)
  if (pending) {
    return handleConfirmationReply(chatbot, message, pending)
  }

  // 2. Slash command.
  if (text.startsWith("/")) {
    const parsed = parseSlash(text)
    const handler = handlersByCommand[parsed.command]
    if (handler) {
      try {
        return await handler({ chatbot, message, args: parsed.args, rest: parsed.rest })
      } catch (err) {
        return {
          reply: `Command failed: ${err instanceof Error ? err.message : String(err)}`,
          detected_intent: `slash:${parsed.command}`,
          tool_calls: [],
          status: "executed_error",
          error_message: err instanceof Error ? err.message : String(err),
        }
      }
    }
    // Unknown slash → fall through to NL with a hint.
    return {
      reply: `Unknown command \`${parsed.command}\`. Try /help, or just ask in plain words.`,
      detected_intent: `slash:unknown`,
      tool_calls: [],
      status: "executed",
      result_summary: `unknown_command ${parsed.command}`,
    }
  }

  // 3. NL.
  return handleNaturalLanguage(chatbot, message)
}

async function handleConfirmationReply(
  chatbot: Chatbot,
  message: IncomingMessage,
  pending: { id: string; pending_action: { tool_name: string; args: unknown; preview_text: string } },
): Promise<RouteResult> {
  const accepted = message.text.trim().toUpperCase() === "YES"
  if (!accepted) {
    await consumeConfirmation(pending.id, "cancelled")
    return {
      reply: "Cancelled.",
      detected_intent: "confirmation_reply",
      tool_calls: [],
      status: "executed",
      result_summary: `cancelled ${pending.pending_action.tool_name}`,
    }
  }
  await consumeConfirmation(pending.id, "executed")
  // The bot's tool rules may have changed since the call was parked.
  if (!isToolAllowed(pending.pending_action.tool_name, chatbot.allowed_tools, chatbot.forbidden_tools)) {
    return {
      reply: `\`${pending.pending_action.tool_name}\` is no longer allowed for this bot, so nothing was run.`,
      detected_intent: "confirmation_reply",
      tool_calls: [],
      status: "executed",
      result_summary: `blocked ${pending.pending_action.tool_name}`,
    }
  }
  const t0 = Date.now()
  const r = await callMcpTool(
    pending.pending_action.tool_name,
    pending.pending_action.args,
  )
  const log: ToolCallLog = {
    tool_name: pending.pending_action.tool_name,
    args: pending.pending_action.args,
    status: r.ok ? "success" : "error",
    latency_ms: Date.now() - t0,
    result: r.ok ? r.content : r.error,
  }
  if (!r.ok) {
    return {
      reply: `Confirmed, but ${pending.pending_action.tool_name} failed: ${r.error}`,
      detected_intent: "confirmation_reply",
      tool_calls: [log],
      status: "executed_error",
      error_message: r.error,
    }
  }
  return {
    reply: formatToolResult(pending.pending_action.tool_name, r.content),
    detected_intent: "confirmation_reply",
    tool_calls: [log],
    status: "executed",
    result_summary: `executed ${pending.pending_action.tool_name}`,
  }
}

export function formatToolResult(toolName: string, content: string | undefined): string {
  const text = (content ?? "").trim()
  if (!text) return `✅ \`${toolName}\` ran.`
  if (text.length <= 1500) return `✅ \`${toolName}\` ran.\n\n${text}`
  return `✅ \`${toolName}\` ran. The result is long, so here is the start:\n\n${text.slice(0, 1400)}…`
}
