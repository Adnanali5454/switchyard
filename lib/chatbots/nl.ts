/**
 * Language layer: the tool loop behind every bot.
 *
 *   1. System prompt = default (or SWITCHYARD_SYSTEM_PROMPT) + bot override.
 *   2. Tool catalogue from every enabled MCP server, filtered by the bot's
 *      allowed_tools / forbidden_tools globs.
 *   3. Recent exchanges with the same sender are replayed (memory_turns).
 *   4. Loop up to max_nl_iterations:
 *        - ask the model (falling back to fallback_model_id on error)
 *        - a tool call matching require_confirm_patterns is parked and the
 *          user is asked to reply YES
 *        - any other tool call runs, and its result goes back to the model
 *      Text with no tool calls is the reply.
 */
import {
  type GenerateTextResult,
  generateTextWithFallback,
  type TextContentBlock,
  type TextMessage,
} from "@/lib/llm"

import { isToolAllowed, matchesAny } from "./allowlist"
import { createPendingConfirmation } from "./confirmation"
import { loadMemory } from "./memory"
import { callMcpTool, listMcpTools } from "./mcp-client"
import { buildSystemPrompt } from "./personality"
import type { Chatbot, IncomingMessage, RouteResult, ToolCallLog } from "./types"

/** Tool output fed back to the model is capped so one tool cannot flood the context. */
export const MAX_TOOL_RESULT_CHARS = 12_000

export function clip(text: string, max = MAX_TOOL_RESULT_CHARS): string {
  return text.length <= max ? text : `${text.slice(0, max)}\n[truncated ${text.length - max} characters]`
}

export async function handleNaturalLanguage(
  chatbot: Chatbot,
  message: IncomingMessage,
): Promise<RouteResult> {
  const system = buildSystemPrompt(chatbot)

  let catalogue
  try {
    catalogue = await listMcpTools()
  } catch (err) {
    return {
      reply: "I cannot reach my tools right now. Please try again in a minute.",
      detected_intent: "nl",
      tool_calls: [],
      status: "executed_error",
      error_message: `mcp_unavailable: ${err instanceof Error ? err.message : String(err)}`,
    }
  }
  const tools = catalogue.tools.filter((t) =>
    isToolAllowed(t.name, chatbot.allowed_tools, chatbot.forbidden_tools),
  )
  const allowedNames = new Set(tools.map((t) => t.name))

  const history = await loadMemory(chatbot.id, message.sender_id, chatbot.memory_turns).catch(
    () => [] as TextMessage[],
  )
  const messages: TextMessage[] = [...history, { role: "user", content: message.text }]
  const toolCallLog: ToolCallLog[] = []
  let finalText = ""
  let modelUsed = chatbot.model_id
  let rounds = 0

  while (rounds < chatbot.max_nl_iterations) {
    rounds++
    let result: GenerateTextResult & { usedFallback: boolean }
    try {
      result = await generateTextWithFallback(
        {
          model: chatbot.model_id,
          system,
          messages,
          tools: tools.length > 0 ? tools : undefined,
          maxTokens: 2048,
        },
        chatbot.fallback_model_id,
      )
    } catch (err) {
      return {
        reply: "The language model is not answering right now. Please try again shortly.",
        detected_intent: "nl",
        tool_calls: toolCallLog,
        status: "executed_error",
        error_message: `provider_error: ${err instanceof Error ? err.message : String(err)}`,
      }
    }
    modelUsed = result.usedFallback ? (chatbot.fallback_model_id ?? chatbot.model_id) : chatbot.model_id
    finalText = result.text.trim()
    const calls = result.toolCalls
    if (calls.length === 0) break

    const toolResults: TextContentBlock[] = []
    for (const call of calls) {
      // The model can only see allowed tools, but never trust it to obey.
      if (!allowedNames.has(call.name)) {
        toolCallLog.push({ tool_name: call.name, args: call.input, status: "error", latency_ms: 0, result: "not_allowed" })
        toolResults.push({
          type: "tool_result",
          toolUseId: call.id,
          content: `Tool "${call.name}" is not available to this bot.`,
          isError: true,
        })
        continue
      }
      if (matchesAny(call.name, chatbot.require_confirm_patterns)) {
        const preview = formatConfirmationPreview(call.name, call.input)
        await createPendingConfirmation(chatbot.id, message.sender_id, {
          tool_name: call.name,
          args: call.input,
          preview_text: preview,
        })
        toolCallLog.push({
          tool_name: call.name,
          args: call.input,
          status: "success",
          latency_ms: 0,
          result: "awaiting_confirmation",
        })
        return {
          reply: `⚠️ *Confirm:* ${preview}\n\nReply *YES* within 60 seconds to go ahead. Anything else cancels.`,
          detected_intent: "nl",
          tool_calls: toolCallLog,
          status: "awaiting_confirm",
          result_summary: `pending confirmation for ${call.name}`,
          model_used: modelUsed,
        }
      }
      const startedAt = Date.now()
      const r = await callMcpTool(call.name, call.input)
      toolCallLog.push({
        tool_name: call.name,
        args: call.input,
        status: r.ok ? "success" : "error",
        latency_ms: Date.now() - startedAt,
        result: clip(r.ok ? (r.content ?? "") : (r.error ?? "error"), 2000),
      })
      toolResults.push({
        type: "tool_result",
        toolUseId: call.id,
        content: clip(r.ok ? r.content || "(empty result)" : `Error: ${r.error}`),
        isError: !r.ok,
      })
    }

    const assistant: TextContentBlock[] = []
    if (finalText) assistant.push({ type: "text", text: finalText })
    for (const c of calls) assistant.push({ type: "tool_use", id: c.id, name: c.name, input: c.input })
    messages.push({ role: "assistant", content: assistant })
    messages.push({ role: "user", content: toolResults })
    finalText = ""
  }

  if (!finalText) {
    finalText =
      rounds >= chatbot.max_nl_iterations
        ? `I hit my limit of ${chatbot.max_nl_iterations} tool rounds. Try a more specific request.`
        : "(no reply)"
  }
  return {
    reply: finalText,
    detected_intent: "nl",
    tool_calls: toolCallLog,
    status: "executed",
    result_summary: `${toolCallLog.length} tool call(s)`,
    model_used: modelUsed,
  }
}

export function formatConfirmationPreview(toolName: string, args: unknown): string {
  let summary: string
  try {
    summary = JSON.stringify(args ?? {})
  } catch {
    summary = "<unrepresentable>"
  }
  if (summary.length > 200) summary = `${summary.slice(0, 197)}...`
  return `\`${toolName}\` with \`${summary}\``
}
