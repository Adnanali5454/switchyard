/**
 * Small crypto helpers.
 *
 *   - timingSafeEqualString: constant-time comparison for secrets and tokens.
 *   - encrypt / decrypt: AES-256-GCM for credentials at rest. The key is
 *     derived from ENCRYPTION_KEY (at least 32 characters) with SHA-256.
 *     Format: "v1:" + base64(iv(12) | tag(16) | ciphertext).
 */
import crypto from "node:crypto"

export function timingSafeEqualString(a: string, b: string): boolean {
  const ab = Buffer.from(a, "utf8")
  const bb = Buffer.from(b, "utf8")
  if (ab.length !== bb.length) {
    // Still spend comparable time so length is the only thing that leaks.
    crypto.timingSafeEqual(ab, ab)
    return false
  }
  return crypto.timingSafeEqual(ab, bb)
}

const MIN_KEY_LENGTH = 32

export function isKeyConfigured(): boolean {
  return (process.env.ENCRYPTION_KEY ?? "").length >= MIN_KEY_LENGTH
}

function key(): Buffer {
  const raw = process.env.ENCRYPTION_KEY ?? ""
  if (raw.length < MIN_KEY_LENGTH) {
    throw new Error(`ENCRYPTION_KEY must be at least ${MIN_KEY_LENGTH} characters`)
  }
  return crypto.createHash("sha256").update(raw, "utf8").digest()
}

export function encrypt(plaintext: string): string {
  const iv = crypto.randomBytes(12)
  const cipher = crypto.createCipheriv("aes-256-gcm", key(), iv)
  const body = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()])
  const tag = cipher.getAuthTag()
  return `v1:${Buffer.concat([iv, tag, body]).toString("base64")}`
}

export function decrypt(blob: string): string {
  if (!blob.startsWith("v1:")) throw new Error("unknown ciphertext format")
  const raw = Buffer.from(blob.slice(3), "base64")
  if (raw.length < 28) throw new Error("ciphertext too short")
  const iv = raw.subarray(0, 12)
  const tag = raw.subarray(12, 28)
  const body = raw.subarray(28)
  const decipher = crypto.createDecipheriv("aes-256-gcm", key(), iv)
  decipher.setAuthTag(tag)
  return Buffer.concat([decipher.update(body), decipher.final()]).toString("utf8")
}

/** Encrypt a JSON object, or return "" for an empty one. */
export function encryptJson(value: Record<string, string>): string {
  if (Object.keys(value).length === 0) return ""
  return encrypt(JSON.stringify(value))
}

/** Decrypt a JSON object; an empty blob, missing key or bad blob gives {}. */
export function decryptJson(blob: string | null | undefined): Record<string, string> {
  if (!blob || !isKeyConfigured()) return {}
  try {
    const parsed = JSON.parse(decrypt(blob)) as unknown
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {}
    const out: Record<string, string> = {}
    for (const [k, v] of Object.entries(parsed)) if (typeof v === "string") out[k] = v
    return out
  } catch {
    return {}
  }
}

/** Mask secret values for display: keep the last 4 characters. */
export function maskSecrets(values: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {}
  for (const [k, v] of Object.entries(values)) {
    out[k] = v.length <= 4 ? "••••" : `••••${v.slice(-4)}`
  }
  return out
}

/**
 * Merge an edited secrets object onto the stored one. A value that still
 * contains the mask character means "unchanged"; an empty string removes
 * the key; anything else replaces it.
 */
export function mergeSecrets(
  stored: Record<string, string>,
  edited: Record<string, unknown>,
): Record<string, string> {
  const out: Record<string, string> = {}
  for (const [k, raw] of Object.entries(edited)) {
    if (typeof raw !== "string") continue
    const v = raw.trim()
    if (v === "") continue
    if (v.includes("•")) {
      if (stored[k] !== undefined) out[k] = stored[k]
      continue
    }
    out[k] = v
  }
  return out
}
