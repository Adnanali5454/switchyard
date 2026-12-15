/**
 * Adapter + template registry. Adding a platform:
 *   1. Create lib/chatbots/platforms/<name>.ts implementing PlatformAdapter
 *      and exporting both `<name>Adapter` and `<name>Template`.
 *   2. Add the import + entries below.
 *   3. Update PlatformName in lib/chatbots/types.ts.
 *   4. Run typecheck — TypeScript flags any missing wiring.
 */
import { discordAdapter, discordTemplate } from "./platforms/discord"
import { slackAdapter, slackTemplate } from "./platforms/slack"
import { smsAdapter, smsTemplate } from "./platforms/sms"
import { telegramAdapter, telegramTemplate } from "./platforms/telegram"
import { webchatAdapter, webchatTemplate } from "./platforms/webchat"
import { whatsappAdapter, whatsappTemplate } from "./platforms/whatsapp"
import type { PlatformAdapter, PlatformTemplate } from "./platforms/types"
import type { PlatformName } from "./types"

export const PLATFORM_ADAPTERS: Record<PlatformName, PlatformAdapter> = {
  telegram: telegramAdapter,
  slack: slackAdapter,
  discord: discordAdapter,
  whatsapp: whatsappAdapter,
  webchat: webchatAdapter,
  sms: smsAdapter,
}

export const PLATFORM_TEMPLATES: Record<PlatformName, PlatformTemplate> = {
  telegram: telegramTemplate,
  slack: slackTemplate,
  discord: discordTemplate,
  whatsapp: whatsappTemplate,
  webchat: webchatTemplate,
  sms: smsTemplate,
}

export function getAdapter(platform: PlatformName): PlatformAdapter {
  const adapter = PLATFORM_ADAPTERS[platform]
  if (!adapter) throw new Error(`No adapter registered for ${platform}`)
  return adapter
}

export function getTemplate(platform: PlatformName): PlatformTemplate {
  const tmpl = PLATFORM_TEMPLATES[platform]
  if (!tmpl) throw new Error(`No template registered for ${platform}`)
  return tmpl
}
