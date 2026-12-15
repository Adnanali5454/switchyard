/**
 * Platform adapter contract — every platform implements this.
 *
 * Adding a new platform = 1 new file + 1 registry entry.
 */
import type {
  ChatTarget,
  Chatbot,
  IncomingMessage,
  OutgoingMessage,
  PlatformName,
  SendResult,
  VerifyResult,
} from "../types"

export interface TemplateField {
  key: string
  label: string
  type: "text" | "password" | "select" | "textarea"
  required: boolean
  placeholder?: string
  helpText?: string
  options?: string[]
}

export interface PlatformTemplate {
  platform: PlatformName
  label: string
  icon: string
  color: string
  description: string
  /** Auth fields shown in the admin builder. */
  fields: TemplateField[]
  /** Long markdown rendered in setup step. {webhook_url} + {webhook_secret} are replaced. */
  setupInstructions: string
  defaultPersonality: string
  defaultAllowedTools: string[]
  defaultRequireConfirmPatterns: string[]
}

export interface AdapterRequest {
  /** Raw Web API Request. Adapter is responsible for reading body in a way that preserves
   *  the raw bytes (for HMAC), since `.json()` consumes the stream. */
  req: Request
  /** Pre-buffered body. Adapters that need the raw body for signature verification
   *  receive it here so the route handler buffers ONCE. */
  rawBody: string
}

export interface PlatformAdapter {
  platform: PlatformName

  /** Verify the inbound request really came from the platform. */
  verifyInbound(input: AdapterRequest, chatbot: Chatbot): Promise<VerifyResult>

  /** Convert the platform's body into a normalized IncomingMessage.
   *  Returns null when the payload should be acknowledged-but-ignored
   *  (e.g., bot's own message echoed back, or a non-message event). */
  parseInbound(rawBody: string, chatbot: Chatbot): IncomingMessage | null

  /** Deliver a reply on the platform. */
  sendOutbound(
    chatbot: Chatbot,
    target: ChatTarget,
    message: OutgoingMessage,
  ): Promise<SendResult>

  /** Internal markdown → platform-specific format. */
  formatMessage(text: string): string

  /** Max chars per outbound message before chunking. */
  maxMessageChars: number

  /** Per-platform setup wizard steps shown in admin UI. */
  getSetupInstructions(chatbot: Chatbot): {
    steps: { title: string; body: string; copyable?: string }[]
  }

  /** Optional: programmatically register the webhook URL with the platform.
   *  Return null if registration is manual (Slack, Discord, Twilio). */
  registerWebhook?(
    chatbot: Chatbot,
    webhook_url: string,
  ): Promise<{ ok: boolean; error?: string } | null>
}
