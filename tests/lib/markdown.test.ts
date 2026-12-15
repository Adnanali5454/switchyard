import { describe, expect, it } from "vitest"

import {
  chunkForPlatform,
  escapeForDiscord,
  escapeForSlack,
  escapeForTelegramV1,
  formatForPlatform,
  maxCharsFor,
  truncate,
} from "@/lib/chatbots/markdown"

describe("formatForPlatform", () => {
  it("collapses ** to * for Telegram v1", () => {
    expect(formatForPlatform("**hello**", "telegram")).toBe("*hello*")
  })
  it("collapses ** to * for Slack", () => {
    expect(formatForPlatform("**hello**", "slack")).toBe("*hello*")
  })
  it("preserves ** for Discord (GFM)", () => {
    expect(formatForPlatform("**hello**", "discord")).toBe("**hello**")
  })
  it("strips all markdown for SMS", () => {
    expect(formatForPlatform("**bold** _italic_ `code` ~strike~", "sms")).toBe(
      "bold italic code strike",
    )
  })
  it("strips markdown links for SMS", () => {
    expect(formatForPlatform("[click](https://example.com)", "sms")).toBe(
      "click (https://example.com)",
    )
  })
  it("converts markdown links to Slack format", () => {
    expect(formatForPlatform("[click](https://example.com)", "slack")).toBe(
      "<https://example.com|click>",
    )
  })
})

describe("chunkForPlatform", () => {
  it("returns single chunk when under limit", () => {
    expect(chunkForPlatform("hello", "telegram")).toEqual(["hello"])
  })
  it("splits on double newlines when over limit", () => {
    const a = "a".repeat(3500)
    const b = "b".repeat(3500)
    const out = chunkForPlatform(`${a}\n\n${b}`, "telegram")
    expect(out.length).toBeGreaterThanOrEqual(2)
    expect(out[0]).toContain("a")
    expect(out[1]).toContain("b")
  })
})

describe("maxCharsFor", () => {
  it("returns the documented platform limits", () => {
    expect(maxCharsFor("telegram")).toBe(4000)
    expect(maxCharsFor("discord")).toBe(1900)
    expect(maxCharsFor("sms")).toBe(1500)
  })
})

describe("escape helpers", () => {
  it("escapes Telegram v1 special chars", () => {
    expect(escapeForTelegramV1("_*`[]")).toBe("\\_\\*\\`\\[\\]")
    expect(escapeForTelegramV1(null)).toBe("")
  })
  it("escapes Slack <, >, & in user content", () => {
    expect(escapeForSlack("<hi>")).toBe("&lt;hi&gt;")
  })
  it("escapes Discord formatting", () => {
    expect(escapeForDiscord("*x*")).toBe("\\*x\\*")
  })
})

describe("truncate", () => {
  it("keeps short strings", () => {
    expect(truncate("hi", 10)).toBe("hi")
  })
  it("adds ellipsis when over limit", () => {
    expect(truncate("abcdefghij", 5)).toBe("abcd…")
  })
})
