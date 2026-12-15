/**
 * Minimal, dependency-free LLM client with tool calling.
 *
 * Model ids are "<provider>:<model>":
 *   anthropic:claude-haiku-5-5     Anthropic Messages API   (ANTHROPIC_API_KEY)
 *   openai:gpt-4.1-mini            OpenAI Chat Completions  (OPENAI_API_KEY, OPENAI_BASE_URL)
 *   openrouter:<vendor>/<model>    OpenRouter               (OPENROUTER_API_KEY)
 *   ollama:llama3.1                Local Ollama             (OLLAMA_BASE_URL, no key)
 *
 * Every provider is reduced to one shape: text plus a list of tool calls.
 * Conversation history uses Anthropic-style content blocks and is translated
 * for OpenAI-compatible endpoints.
 */

export interface TextBlock {
  type: "text"
  text: string
}
export interface ToolUseBlock {
  type: "tool_use"
  id: string
  name: string
  input: unknown
}
export interface ToolResultBlock {
  type: "tool_result"
  toolUseId: string
  content: string
  isError?: boolean
}
export type TextContentBlock = TextBlock | ToolUseBlock | ToolResultBlock

export interface TextMessage {
  role: "user" | "assistant"
  content: string | TextContentBlock[]
}

export interface TextToolCall {
  id: string
  name: string
  input: unknown
}

export interface ToolDefinition {
  name: string
  description: string
  inputSchema: Record<string, unknown>
}

export interface GenerateTextInput {
  model: string
  system?: string
  messages: TextMessage[]
  tools?: ToolDefinition[]
  maxTokens?: number
  /** Request timeout in ms (default 60s). */
  timeoutMs?: number
}

export interface GenerateTextResult {
  text: string
  toolCalls: TextToolCall[]
  model: string
  usage?: { inputTokens?: number; outputTokens?: number }
}

export type ProviderName = "anthropic" | "openai" | "openrouter" | "ollama"

export class LlmError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message)
    this.name = "LlmError"
  }
}

export function parseModelId(id: string): { provider: ProviderName; model: string } {
  const idx = id.indexOf(":")
  if (idx <= 0) throw new LlmError(`model id "${id}" must look like provider:model`)
  const provider = id.slice(0, idx) as ProviderName
  const model = id.slice(idx + 1).trim()
  if (!["anthropic", "openai", "openrouter", "ollama"].includes(provider)) {
    throw new LlmError(`unknown provider "${provider}"`)
  }
  if (!model) throw new LlmError(`model id "${id}" has no model name`)
  return { provider, model }
}

/** True when the credentials a provider needs are present. */
export function isProviderConfigured(provider: ProviderName): boolean {
  switch (provider) {
    case "anthropic":
      return Boolean(process.env.ANTHROPIC_API_KEY)
    case "openai":
      return Boolean(process.env.OPENAI_API_KEY)
    case "openrouter":
      return Boolean(process.env.OPENROUTER_API_KEY)
    case "ollama":
      return true
  }
}

export async function generateText(input: GenerateTextInput): Promise<GenerateTextResult> {
  const { provider, model } = parseModelId(input.model)
  if (!isProviderConfigured(provider)) {
    throw new LlmError(`provider "${provider}" is not configured (missing API key)`)
  }
  if (provider === "anthropic") return callAnthropic(model, input)
  const base =
    provider === "openai"
      ? process.env.OPENAI_BASE_URL || "https://api.openai.com/v1"
      : provider === "openrouter"
        ? "https://openrouter.ai/api/v1"
        : process.env.OLLAMA_BASE_URL || "http://localhost:11434/v1"
  const key =
    provider === "openai"
      ? process.env.OPENAI_API_KEY
      : provider === "openrouter"
        ? process.env.OPENROUTER_API_KEY
        : undefined
  return callOpenAiCompatible(base.replace(/\/+$/, ""), key, model, input)
}

async function postJson(
  url: string,
  headers: Record<string, string>,
  body: unknown,
  timeoutMs: number,
): Promise<unknown> {
  let res: Response
  try {
    res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...headers },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    })
  } catch (err) {
    throw new LlmError(`request failed: ${err instanceof Error ? err.message : String(err)}`)
  }
  const text = await res.text()
  if (!res.ok) {
    throw new LlmError(`HTTP ${res.status}: ${text.slice(0, 300)}`, res.status)
  }
  try {
    return JSON.parse(text)
  } catch {
    throw new LlmError("provider returned malformed JSON")
  }
}

// ---------------------------------------------------------------- Anthropic

interface AnthropicResponse {
  model?: string
  content?: Array<
    | { type: "text"; text: string }
    | { type: "tool_use"; id: string; name: string; input: unknown }
    | { type: string }
  >
  usage?: { input_tokens?: number; output_tokens?: number }
}

export function toAnthropicMessages(messages: TextMessage[]): unknown[] {
  return messages.map((m) => ({
    role: m.role,
    content:
      typeof m.content === "string"
        ? m.content
        : m.content.map((b) => {
            if (b.type === "tool_result") {
              return {
                type: "tool_result",
                tool_use_id: b.toolUseId,
                content: b.content,
                ...(b.isError ? { is_error: true } : {}),
              }
            }
            return b
          }),
  }))
}

async function callAnthropic(model: string, input: GenerateTextInput): Promise<GenerateTextResult> {
  const body: Record<string, unknown> = {
    model,
    max_tokens: input.maxTokens ?? 2048,
    messages: toAnthropicMessages(input.messages),
  }
  if (input.system) body.system = input.system
  if (input.tools?.length) {
    body.tools = input.tools.map((t) => ({
      name: t.name,
      description: t.description,
      input_schema: t.inputSchema,
    }))
  }
  const base = (process.env.ANTHROPIC_BASE_URL || "https://api.anthropic.com").replace(/\/+$/, "")
  const json = (await postJson(
    `${base}/v1/messages`,
    {
      "x-api-key": process.env.ANTHROPIC_API_KEY ?? "",
      "anthropic-version": "2023-06-01",
    },
    body,
    input.timeoutMs ?? 60_000,
  )) as AnthropicResponse
  const text: string[] = []
  const toolCalls: TextToolCall[] = []
  for (const block of json.content ?? []) {
    if (block.type === "text" && "text" in block) text.push(block.text)
    if (block.type === "tool_use" && "id" in block) {
      toolCalls.push({ id: block.id, name: block.name, input: block.input ?? {} })
    }
  }
  return {
    text: text.join("\n").trim(),
    toolCalls,
    model: json.model ?? model,
    usage: { inputTokens: json.usage?.input_tokens, outputTokens: json.usage?.output_tokens },
  }
}

// ---------------------------------------------------- OpenAI-compatible APIs

interface OpenAiResponse {
  model?: string
  choices?: Array<{
    message?: {
      content?: string | null
      tool_calls?: Array<{ id: string; function: { name: string; arguments: string } }>
    }
  }>
  usage?: { prompt_tokens?: number; completion_tokens?: number }
}

export function toOpenAiMessages(system: string | undefined, messages: TextMessage[]): unknown[] {
  const out: unknown[] = []
  if (system) out.push({ role: "system", content: system })
  for (const m of messages) {
    if (typeof m.content === "string") {
      out.push({ role: m.role, content: m.content })
      continue
    }
    if (m.role === "assistant") {
      const text = m.content
        .filter((b): b is TextBlock => b.type === "text")
        .map((b) => b.text)
        .join("\n")
      const calls = m.content
        .filter((b): b is ToolUseBlock => b.type === "tool_use")
        .map((b) => ({
          id: b.id,
          type: "function",
          function: { name: b.name, arguments: JSON.stringify(b.input ?? {}) },
        }))
      out.push({ role: "assistant", content: text || null, ...(calls.length ? { tool_calls: calls } : {}) })
      continue
    }
    const text: string[] = []
    for (const b of m.content) {
      if (b.type === "tool_result") {
        out.push({ role: "tool", tool_call_id: b.toolUseId, content: b.content })
      } else if (b.type === "text") {
        text.push(b.text)
      }
    }
    if (text.length) out.push({ role: "user", content: text.join("\n") })
  }
  return out
}

function parseArguments(raw: string): unknown {
  if (!raw) return {}
  try {
    return JSON.parse(raw)
  } catch {
    return { _raw: raw }
  }
}

async function callOpenAiCompatible(
  base: string,
  key: string | undefined,
  model: string,
  input: GenerateTextInput,
): Promise<GenerateTextResult> {
  const body: Record<string, unknown> = {
    model,
    max_tokens: input.maxTokens ?? 2048,
    messages: toOpenAiMessages(input.system, input.messages),
  }
  if (input.tools?.length) {
    body.tools = input.tools.map((t) => ({
      type: "function",
      function: { name: t.name, description: t.description, parameters: t.inputSchema },
    }))
    body.tool_choice = "auto"
  }
  const headers: Record<string, string> = {}
  if (key) headers.Authorization = `Bearer ${key}`
  const json = (await postJson(
    `${base}/chat/completions`,
    headers,
    body,
    input.timeoutMs ?? 60_000,
  )) as OpenAiResponse
  const msg = json.choices?.[0]?.message
  return {
    text: (msg?.content ?? "").trim(),
    toolCalls: (msg?.tool_calls ?? []).map((c) => ({
      id: c.id,
      name: c.function.name,
      input: parseArguments(c.function.arguments),
    })),
    model: json.model ?? model,
    usage: { inputTokens: json.usage?.prompt_tokens, outputTokens: json.usage?.completion_tokens },
  }
}

/**
 * Try the primary model; on a provider error, try the fallback once.
 * Returns which model answered so the audit log can record it.
 */
export async function generateTextWithFallback(
  input: GenerateTextInput,
  fallbackModel: string | null | undefined,
): Promise<GenerateTextResult & { usedFallback: boolean }> {
  try {
    return { ...(await generateText(input)), usedFallback: false }
  } catch (err) {
    if (!fallbackModel || fallbackModel === input.model) throw err
    return { ...(await generateText({ ...input, model: fallbackModel })), usedFallback: true }
  }
}
