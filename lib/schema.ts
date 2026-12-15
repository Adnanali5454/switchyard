import { initChatbotsSchema } from "@/lib/chatbots/schema"
import { sql } from "@/lib/db"

/** Idempotent schema. Every statement must be safe to run on every boot. */
export async function initializeSchema(): Promise<void> {
  await sql`CREATE EXTENSION IF NOT EXISTS pgcrypto`.catch(() => {})
  await initChatbotsSchema()
}
