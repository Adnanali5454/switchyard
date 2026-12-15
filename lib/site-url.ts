/**
 * Public and internal base URLs.
 *
 * NEXT_PUBLIC_APP_URL is the address chat platforms call (webhooks) and the
 * address the web chat widget is served from.
 */
function trimSlash(s: string): string {
  return s.replace(/\/+$/, "")
}

export function publicSiteUrl(): string {
  const v = process.env.NEXT_PUBLIC_APP_URL || process.env.APP_URL
  if (v) return trimSlash(v)
  return `http://localhost:${process.env.PORT || 3000}`
}
