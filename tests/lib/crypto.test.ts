import { beforeEach, describe, expect, it } from "vitest"

import {
  decrypt,
  decryptJson,
  encrypt,
  encryptJson,
  isKeyConfigured,
  maskSecrets,
  mergeSecrets,
  timingSafeEqualString,
} from "@/lib/crypto"

describe("crypto", () => {
  beforeEach(() => {
    process.env.ENCRYPTION_KEY = "k".repeat(40)
  })

  it("round-trips text and uses a fresh IV each time", () => {
    const a = encrypt("hello")
    const b = encrypt("hello")
    expect(a).not.toBe(b)
    expect(a.startsWith("v1:")).toBe(true)
    expect(decrypt(a)).toBe("hello")
  })

  it("rejects tampered ciphertext", () => {
    const blob = encrypt("secret value")
    const raw = Buffer.from(blob.slice(3), "base64")
    raw[raw.length - 1] ^= 0xff
    expect(() => decrypt(`v1:${raw.toString("base64")}`)).toThrow()
  })

  it("fails with a different key", () => {
    const blob = encrypt("x")
    process.env.ENCRYPTION_KEY = "z".repeat(40)
    expect(() => decrypt(blob)).toThrow()
    expect(decryptJson(blob)).toEqual({})
  })

  it("needs a key of 32+ characters", () => {
    process.env.ENCRYPTION_KEY = "short"
    expect(isKeyConfigured()).toBe(false)
    expect(() => encrypt("x")).toThrow(/ENCRYPTION_KEY/)
  })

  it("encryptJson keeps only strings and empty objects stay empty", () => {
    expect(encryptJson({})).toBe("")
    const blob = encryptJson({ token: "abc", other: "1" })
    expect(decryptJson(blob)).toEqual({ token: "abc", other: "1" })
    expect(decryptJson("")).toEqual({})
    expect(decryptJson("garbage")).toEqual({})
  })

  it("masks values, keeping the last four characters", () => {
    expect(maskSecrets({ a: "abcdefgh", b: "abc" })).toEqual({ a: "••••efgh", b: "••••" })
  })

  it("mergeSecrets keeps masked values, replaces typed ones and drops blanks", () => {
    const stored = { token: "real-token", secret: "real-secret", gone: "x" }
    const merged = mergeSecrets(stored, { token: "••••oken", secret: "new-secret", gone: "", extra: "e", bad: 5 })
    expect(merged).toEqual({ token: "real-token", secret: "new-secret", extra: "e" })
  })

  it("ignores a masked value for a key that was never stored", () => {
    expect(mergeSecrets({}, { token: "••••abcd" })).toEqual({})
  })

  it("compares strings in constant time", () => {
    expect(timingSafeEqualString("abc", "abc")).toBe(true)
    expect(timingSafeEqualString("abc", "abd")).toBe(false)
    expect(timingSafeEqualString("abc", "abcd")).toBe(false)
  })
})
