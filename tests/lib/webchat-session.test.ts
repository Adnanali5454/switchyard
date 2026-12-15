import { describe, expect, it } from "vitest"

import { signSession, verifySession } from "@/lib/chatbots/platforms/webchat"

const SECRET = "test-secret-abcdef"

describe("webchat session JWT", () => {
  it("round-trips signed → verified", () => {
    const token = signSession("bot-1", "session-xyz", SECRET, 60)
    const payload = verifySession(token, SECRET)
    expect(payload).not.toBeNull()
    expect(payload?.chatbot_id).toBe("bot-1")
    expect(payload?.session_id).toBe("session-xyz")
  })

  it("rejects when secret differs", () => {
    const token = signSession("bot-1", "session-xyz", SECRET, 60)
    expect(verifySession(token, "wrong-secret")).toBeNull()
  })

  it("rejects an expired token", () => {
    // ttl of -10s — issued already expired.
    const token = signSession("bot-1", "session-xyz", SECRET, -10)
    expect(verifySession(token, SECRET)).toBeNull()
  })

  it("rejects a malformed token", () => {
    expect(verifySession("not.a.jwt", SECRET)).toBeNull()
    expect(verifySession("garbage", SECRET)).toBeNull()
  })

  it("rejects after a single-byte tamper of the signature", () => {
    const token = signSession("bot-1", "session-xyz", SECRET, 60)
    const parts = token.split(".")
    const tamperedSig = (parts[2]![0] === "A" ? "B" : "A") + parts[2]!.slice(1) // the first character carries a full six bits; the last may carry fewer
    const tampered = `${parts[0]}.${parts[1]}.${tamperedSig}`
    expect(verifySession(tampered, SECRET)).toBeNull()
  })
})
