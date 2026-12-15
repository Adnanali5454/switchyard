import { z } from "zod"

import { mergeSecrets } from "@/lib/crypto"

import { SLUG_PATTERN, type McpServer, type ServerInput } from "./servers"

const headerName = /^[A-Za-z0-9-]{1,64}$/

export const ServerBody = z.object({
  name: z.string().trim().min(1).max(80),
  slug: z
    .string()
    .trim()
    .regex(SLUG_PATTERN, "Slug: lowercase letters, digits and _ (start with a letter, at most 24)"),
  url: z
    .string()
    .trim()
    .url()
    .refine((u) => /^https?:\/\//i.test(u), "URL must start with http:// or https://"),
  headers: z
    .record(z.string(), z.string().max(4000))
    .default({})
    .refine((h) => Object.keys(h).every((k) => headerName.test(k)), "Header names: letters, digits and dashes"),
  enabled: z.boolean().default(true),
})

export const ServerPatch = ServerBody.partial()

export function mergeServer(current: McpServer, patch: z.infer<typeof ServerPatch>): ServerInput {
  return {
    name: patch.name ?? current.name,
    slug: patch.slug ?? current.slug,
    url: patch.url ?? current.url,
    headers: patch.headers ? mergeSecrets(current.headers, patch.headers) : current.headers,
    enabled: patch.enabled ?? current.enabled,
  }
}
