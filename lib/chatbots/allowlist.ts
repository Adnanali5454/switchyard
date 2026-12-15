/**
 * Glob-based tool allowlist / denylist for chatbots.
 *
 * Patterns support `*` (matches any chars except `/`) and `**` (matches anything).
 * Used to scope a chatbot's MCP tool access.
 *
 *   ["*"]                 → all tools
 *   ["get_*","list_*"]    → only read tools
 *   forbidden: ["delete_*"] → blocks deletes regardless of allowed
 */

export function globMatch(pattern: string, name: string): boolean {
  if (pattern === "*" || pattern === "**") return true
  if (pattern === name) return true
  // Convert glob to regex. * → [^/]*, ** → .*
  const escaped = pattern
    .replace(/[.+^${}()|[\]\\]/g, "\\$&")
    .replace(/\*\*/g, "§§")
    .replace(/\*/g, "[^/]*")
    .replace(/§§/g, ".*")
  return new RegExp(`^${escaped}$`).test(name)
}

export function matchesAny(toolName: string, patterns: string[]): boolean {
  return patterns.some((p) => globMatch(p, toolName))
}

export function isToolAllowed(
  toolName: string,
  allowed: string[],
  forbidden: string[],
): boolean {
  // Forbidden wins.
  if (matchesAny(toolName, forbidden)) return false
  if (allowed.length === 0 || allowed.includes("*")) return true
  return matchesAny(toolName, allowed)
}
