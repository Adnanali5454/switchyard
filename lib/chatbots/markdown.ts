/**
 * Internal markdown ↔ platform format.
 *
 * Internal format: GitHub-flavored markdown. Each adapter calls
 * `formatForPlatform()` on outbound text.
 *
 * Each adapter also calls `chunkForPlatform()` for split-on-newline
 * chunking respecting platform char limits.
 */
import type { PlatformName } from "./types"

const LIMITS: Record<PlatformName, number> = {
  telegram: 4000,
  slack: 39000,
  discord: 1900,
  whatsapp: 1500,
  webchat: 100000,
  sms: 1500,
}

export function maxCharsFor(platform: PlatformName): number {
  return LIMITS[platform]
}

export function formatForPlatform(text: string, platform: PlatformName): string {
  switch (platform) {
    case "telegram":
      return toTelegramV1(text)
    case "slack":
      return toSlackMrkdwn(text)
    case "discord":
      return toDiscordMarkdown(text)
    case "whatsapp":
      return toWhatsAppFormat(text)
    case "webchat":
      return text
    case "sms":
      return stripAllFormatting(text)
  }
}

export function chunkForPlatform(text: string, platform: PlatformName): string[] {
  const limit = LIMITS[platform]
  if (text.length <= limit) return [text]
  return chunkByLimit(text, limit)
}

// ─── Per-platform converters ────────────────────────────────────────

/**
 * Telegram Markdown v1: single * for bold, single _ for italic, ` for code.
 * Special chars in dynamic text must be escaped at the callsite via escapeMd.
 * Convert **bold** → *bold* and *italic* → _italic_ is ambiguous because
 * we can't tell intent from raw text; default: leave authored markdown intact.
 */
function toTelegramV1(text: string): string {
  // Convert GFM ** to single * for Telegram v1.
  return text.replace(/\*\*(.+?)\*\*/g, "*$1*")
}

/**
 * Slack mrkdwn: single *bold*, single _italic_, ` for code.
 * Same convention — collapse ** to single *.
 */
function toSlackMrkdwn(text: string): string {
  return text
    .replace(/\*\*(.+?)\*\*/g, "*$1*")
    // Slack uses <url|label> instead of [label](url).
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, "<$2|$1>")
}

/** Discord supports full GFM markdown including **bold**. Pass through. */
function toDiscordMarkdown(text: string): string {
  return text
}

/** WhatsApp formatting: *bold*, _italic_, ~strike~, ```code```. Collapse **. */
function toWhatsAppFormat(text: string): string {
  return text.replace(/\*\*(.+?)\*\*/g, "*$1*")
}

/** SMS: strip all formatting + links to plain text. */
function stripAllFormatting(text: string): string {
  return text
    .replace(/\*\*(.+?)\*\*/g, "$1")
    .replace(/\*(.+?)\*/g, "$1")
    .replace(/_(.+?)_/g, "$1")
    .replace(/~(.+?)~/g, "$1")
    .replace(/`{1,3}([^`]+)`{1,3}/g, "$1")
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, "$1 ($2)")
    .replace(/^#+\s*/gm, "")
}

// ─── Chunking ───────────────────────────────────────────────────────

function chunkByLimit(text: string, max: number): string[] {
  const parts: string[] = []
  // Prefer splitting on double newline (sections), then single newline.
  const sections = text.split(/\n\n+/)
  let buf = ""
  const flush = () => {
    if (buf) parts.push(buf.trimEnd())
    buf = ""
  }
  for (const section of sections) {
    if ((buf + "\n\n" + section).length > max) {
      flush()
      if (section.length > max) {
        const lines = section.split("\n")
        for (const line of lines) {
          if ((buf + "\n" + line).length > max) {
            flush()
            if (line.length > max) {
              for (let i = 0; i < line.length; i += max) {
                parts.push(line.slice(i, i + max))
              }
            } else {
              buf = line
            }
          } else {
            buf = buf ? buf + "\n" + line : line
          }
        }
      } else {
        buf = section
      }
    } else {
      buf = buf ? buf + "\n\n" + section : section
    }
  }
  flush()
  return parts
}

// ─── Escape helpers (used at adapter callsites for dynamic content) ──

export function escapeForTelegramV1(text: string | number | null | undefined): string {
  if (text === null || text === undefined) return ""
  return String(text).replace(/([_*`[\]])/g, "\\$1")
}

export function escapeForSlack(text: string | number | null | undefined): string {
  if (text === null || text === undefined) return ""
  return String(text)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
}

export function escapeForDiscord(text: string | number | null | undefined): string {
  if (text === null || text === undefined) return ""
  return String(text).replace(/([*_`~|\\])/g, "\\$1")
}

export function truncate(text: string, max: number): string {
  if (text.length <= max) return text
  return text.slice(0, max - 1) + "…"
}
