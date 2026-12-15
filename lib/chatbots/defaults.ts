/** Defaults shared by the schema, the service layer and the admin UI. */

export const DEFAULT_MODEL = "anthropic:claude-haiku-5-5"
export const DEFAULT_FALLBACK_MODEL = "anthropic:claude-sonnet-5-5"

/** Tool names are "<server>__<tool>", so patterns match on the tool part. */
export const DEFAULT_CONFIRM_PATTERNS = [
  "*__delete*",
  "*__remove*",
  "*__send*",
  "*__publish*",
  "*__execute*",
  "*__run*",
]

/** Read-only tools: the safe default for public bots such as web chat. */
export const READ_ONLY_TOOL_PATTERNS = ["*__get*", "*__list*", "*__search*", "*__find*", "*__read*"]

export const DEFAULT_MEMORY_TURNS = 6
export const MAX_MEMORY_TURNS = 20
