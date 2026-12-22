<p align="center">
  <img src="docs/assets/banner.svg" alt="Switchyard" width="100%" />
</p>

<p align="center">
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-6366f1?style=flat-square" alt="MIT license" /></a>
  <img src="https://img.shields.io/badge/Next.js-16-000000?style=flat-square&logo=nextdotjs&logoColor=white" alt="Next.js 16" />
  <img src="https://img.shields.io/badge/PostgreSQL-16-336791?style=flat-square&logo=postgresql&logoColor=white" alt="PostgreSQL" />
  <img src="https://img.shields.io/badge/MCP-2025--06--18-0ea5e9?style=flat-square" alt="MCP Streamable HTTP" />
  <img src="https://img.shields.io/badge/platforms-6-f59e0b?style=flat-square" alt="6 chat platforms" />
  <img src="https://img.shields.io/badge/tests-95-22c55e?style=flat-square" alt="Tests" />
</p>

<h3 align="center">Put your MCP tools in every chat app. One self-hosted gateway for Telegram, Slack, Discord, WhatsApp, SMS and a web chat widget.</h3>

<p align="center">
Connect any number of MCP servers, create a bot per platform, decide which tools each bot may call,<br/>
and let a language model answer messages by calling those tools. Risky tools wait for the user to reply YES.
</p>

---

## See it in action

<p align="center">
  <img src="docs/assets/hero.png" alt="Switchyard hero" width="100%">
</p>

### Demo video

<p align="center">
  <a href="docs/assets/demo.mp4"><img src="docs/assets/demo.gif" alt="Switchyard demo: bots, MCP servers, a bot's settings, tool access and its activity log" width="88%"></a>
  <br><sub>Screen recording (17 s). Click for the full-quality MP4. Shows the bot list, the connected MCP servers, one bot's settings and tool access, and a bot's activity log.</sub>
</p>

### Animated walkthrough

<p align="center">
  <a href="docs/assets/walkthrough.mp4"><img src="docs/assets/walkthrough.gif" alt="Switchyard animated walkthrough" width="88%"></a>
  <br><sub>Feature walkthrough. Click for the MP4.</sub>
</p>

### Screenshots

<table>
<tr><td width="50%"><a href="docs/assets/01-bots.png"><img src="docs/assets/01-bots.png" alt="Bots"></a><br><b>Bots</b><br><sub>One bot per chat platform, with message and error counts.</sub></td><td width="50%"><a href="docs/assets/02-mcp-servers.png"><img src="docs/assets/02-mcp-servers.png" alt="MCP servers"></a><br><b>MCP servers</b><br><sub>Connect any MCP server; every tool is offered to your bots.</sub></td></tr>
<tr><td width="50%"><a href="docs/assets/03-bot-settings.png"><img src="docs/assets/03-bot-settings.png" alt="Bot settings"></a><br><b>Bot settings</b><br><sub>Model, fallback, memory, rate limit and an allow list of who can talk to it.</sub></td><td width="50%"><a href="docs/assets/04-bot-tools.png"><img src="docs/assets/04-bot-tools.png" alt="Tool access"></a><br><b>Tool access</b><br><sub>Narrow each bot to the tools it needs, per server.</sub></td></tr>
<tr><td width="50%"><a href="docs/assets/05-bot-activity.png"><img src="docs/assets/05-bot-activity.png" alt="Activity log"></a><br><b>Activity log</b><br><sub>Every message, the tools called, the model used and the latency.</sub></td><td width="50%"><a href="docs/assets/06-bot-setup.png"><img src="docs/assets/06-bot-setup.png" alt="Platform setup"></a><br><b>Platform setup</b><br><sub>Step-by-step webhook setup for Slack, Telegram, Discord, WhatsApp, SMS or web chat.</sub></td></tr>
</table>

### How it works

A message arrives from a chat platform webhook, the gateway checks who sent it, lets a model choose among your MCP tools, asks for confirmation before risky ones, and sends the reply back, logging each step.

```mermaid
sequenceDiagram
  participant U as User on Telegram, Slack, Discord, SMS or web
  participant G as Switchyard webhook
  participant A as Allow list + rate limit
  participant M as Model (with fallback)
  participant T as MCP servers (tools)
  U->>G: message
  G->>A: check sender
  A->>M: prompt + allowed tools
  M->>T: tools/call
  T-->>M: result
  alt risky tool
    M-->>U: ask for confirmation
  end
  M-->>G: reply
  G-->>U: answer
  G->>G: audit log row
```

<sub>All media above was captured from a local run against seeded dummy data (fake names, `example.com` addresses). No chat platform or model key is connected, so no messages were sent; the two MCP servers are small local mocks (6 and 4 tools) so the tool lists are real connections, and the bots and activity log were seeded with invented data.</sub>

## Table of contents

- [See it in action](#see-it-in-action)
- [Why Switchyard](#why-switchyard)
- [What you get](#what-you-get)
- [How it works](#how-it-works)
- [Quick start](#quick-start)
- [Configuration](#configuration)
- [Your first bot in five minutes](#your-first-bot-in-five-minutes)
- [Connecting MCP servers](#connecting-mcp-servers)
- [Platforms](#platforms)
- [Tool access rules](#tool-access-rules)
- [Confirmations](#confirmations)
- [Language models](#language-models)
- [Conversation memory and slash commands](#conversation-memory-and-slash-commands)
- [The web chat widget](#the-web-chat-widget)
- [Activity log](#activity-log)
- [Admin API](#admin-api)
- [Data model](#data-model)
- [Security](#security)
- [Testing](#testing)
- [Deployment](#deployment)
- [Project layout](#project-layout)
- [Known limits](#known-limits)
- [Roadmap](#roadmap)
- [Contributing](#contributing)
- [License and credit](#license-and-credit)

---

## Why Switchyard

The Model Context Protocol made it easy to expose a system as a set of tools. Using those tools still mostly means sitting at a desktop AI client. Your team, however, lives in Slack, your customers write on WhatsApp, and your phone has Telegram. Switchyard is the switchyard between them: messages come in from any platform, a model picks the right tool from your MCP servers, and the answer goes back where the question came from.

| | Building a bot per platform | Hosted bot builders | Switchyard |
|---|---|---|---|
| **Tools** | Hand-written integrations | Their connector catalogue | Any MCP server you run or trust |
| **Platforms** | One codebase each | Usually a few | Telegram, Slack, Discord, WhatsApp, SMS, web chat |
| **Models** | Whatever you wired in | Theirs | Anthropic, OpenAI, OpenRouter, any OpenAI-compatible API, local Ollama |
| **Safety** | Up to you | Varies | Per-bot allow and forbid lists, YES confirmation, sender allow lists, rate limits |
| **Data** | Yours | Their cloud | Your Postgres, credentials encrypted at rest |
| **Cost** | Engineering time | Monthly per seat or message | Free software plus your model usage |

## What you get

- **A multi-platform gateway.** Six adapters with real signature verification: Telegram secret token, Slack HMAC with replay window, Discord Ed25519, Twilio HMAC-SHA1 for WhatsApp and SMS, and signed session tokens for the web widget.
- **An MCP client built in.** Streamable HTTP transport (protocol `2025-06-18`), JSON and SSE responses, session ids, automatic re-initialisation when a server restarts, paged `tools/list`, and a 60 second tool catalogue cache.
- **A tool loop with guard rails.** The model only sees tools its bot is allowed to use. Every call is re-checked before it runs, and tool output is passed back as data, not instructions.
- **Confirmations for risky tools.** Tools that match patterns such as `*__delete*` or `*__send*` pause and show the exact arguments. Nothing happens until that same sender replies YES within 60 seconds.
- **Bring your own model.** `anthropic:`, `openai:`, `openrouter:` and `ollama:` model ids, a fallback model per bot, and base URL overrides for gateways and self-hosted endpoints.
- **Short-term memory.** Each sender gets the last few turns of context (configurable, 24 hour window) and can wipe it with `/reset`.
- **A clean admin console.** Bots, MCP servers, a per-bot tool inspector, a test console that runs the full pipeline, setup instructions per platform and a searchable activity log.
- **An embeddable web chat.** One `<script>` tag, locked to the origins you list, styled with your title, accent colour and greeting.
- **A full audit trail.** Every inbound message, its intent, tool calls, reply, model used, latency and status, with duplicate deliveries detected and dropped.

## How it works

```mermaid
flowchart LR
    subgraph Platforms
      TG[Telegram]
      SL[Slack]
      DC[Discord]
      WA[WhatsApp]
      SM[SMS]
      WC[Web widget]
    end
    TG & SL & DC & WA & SM --> WH["/api/chatbots/:id/webhook"]
    WC --> WS["/api/chatbots/:id/webchat/send"]
    WH --> V{Verify signature}
    WS --> V
    V -->|ok| A["Admit: dedupe, allow list, rate limit"]
    A --> R{Router}
    R -->|/help /status /reset| S[Slash command]
    R -->|YES or no| C[Pending confirmation]
    R -->|anything else| L[LLM tool loop]
    L <-->|tools/list, tools/call| M[(MCP servers)]
    L -->|risky tool| C
    C -->|YES| M
    S & L & C --> D[Reply on the same platform]
    D --> AU[(Audit log)]
```

1. **Verify.** The adapter for the bot's platform checks the request signature against that bot's secret. Failures are answered with 401 and logged.
2. **Admit.** The audit row is written first, keyed on the platform's message id, so a retried delivery is recognised and dropped. Then the sender allow list and the per-bot rate limit run.
3. **Route.** Slash commands are answered directly. A YES or anything else from a sender with a pending confirmation resolves it. Everything else goes to the model.
4. **Answer.** The model gets the bot's instructions, recent memory and the allowed tools. It may call tools for up to the configured number of rounds. Each call is checked against the allow and forbid lists, and calls matching a confirmation pattern stop the loop and ask the user.
5. **Reply.** The answer is sent back through the platform's API (or returned directly for web chat and Discord interactions), and the audit row is completed with the reply, tools, model and latency.

Webhook routes acknowledge quickly and do the model work after the response (`after()` in Next.js), so platforms that time out after a few seconds do not retry.

## Quick start

New to this? Follow the [step-by-step guide](docs/STEP_BY_STEP.md). It starts from an empty computer.

**Requirements:** Node.js 20 or newer, PostgreSQL 14 or newer (16 recommended), and an API key for at least one model provider (or a local Ollama).

```bash
git clone https://github.com/Adnanali5454/switchyard
cd switchyard
npm install

# Postgres in Docker (or point DATABASE_URL at your own)
docker compose up -d db

cp .env.example .env
# Fill in ADMIN_PASSWORD, SESSION_SECRET, ENCRYPTION_KEY and one model key:
#   openssl rand -base64 48   # SESSION_SECRET
#   openssl rand -base64 48   # ENCRYPTION_KEY

npm run dev
```

Open http://localhost:3000/admin and sign in with `ADMIN_PASSWORD`. Tables are created on first use, so there is no migration step.

Chat platforms need to reach your webhooks over public HTTPS. In development, run a tunnel (`cloudflared tunnel --url http://localhost:3000` or `ngrok http 3000`) and set `NEXT_PUBLIC_APP_URL` to the tunnel's address.

**Everything in Docker:**

```bash
docker compose --profile full up --build
```

## Configuration

All settings are environment variables. `.env.example` documents each one.

| Variable | Required | Purpose |
|---|---|---|
| `DATABASE_URL` | Yes | PostgreSQL connection string |
| `ADMIN_PASSWORD` | Yes | Password for the admin console (8+ characters) |
| `SESSION_SECRET` | Yes | Signs the admin session cookie (32+ characters) |
| `ENCRYPTION_KEY` | Yes | Encrypts bot credentials and MCP headers with AES-256-GCM (32+ characters). **Back it up.** |
| `NEXT_PUBLIC_APP_URL` | Yes in production | Public HTTPS origin used for webhook URLs and the widget script |
| `NEXT_PUBLIC_APP_NAME` | No | Name shown in the console (default `Switchyard`) |
| `SWITCHYARD_SYSTEM_PROMPT` | No | Replaces the built-in system prompt for every bot |
| `ANTHROPIC_API_KEY`, `ANTHROPIC_BASE_URL` | One provider | Anthropic Messages API, optionally through a proxy |
| `OPENAI_API_KEY`, `OPENAI_BASE_URL` | One provider | OpenAI or any OpenAI-compatible endpoint (Azure, Groq, Together, vLLM, LM Studio) |
| `OPENROUTER_API_KEY` | One provider | OpenRouter |
| `OLLAMA_BASE_URL` | One provider | Local models, default `http://localhost:11434/v1` |
| `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_WHATSAPP_FROM`, `TWILIO_SMS_FROM` | For Twilio bots | Defaults for WhatsApp and SMS bots that do not carry their own credentials |
| `DATABASE_POOL_MAX` | No | Postgres pool size (default 10) |

## Your first bot in five minutes

1. **Add an MCP server.** In **MCP servers**, click **Add server**, give it a name and a short slug (`notes`, `crm`, `github`), paste its Streamable HTTP URL and any headers it needs, such as `Authorization: Bearer ...`. Switchyard connects immediately and shows how many tools it found.
2. **Create a bot.** In **Bots**, click **New bot** and choose a platform. Paste the credentials the form asks for (for Telegram, the token from BotFather).
3. **Register the webhook.** For Telegram the webhook is registered for you. For the other platforms, the **Setup** tab shows the exact URL and steps to paste into the platform's console.
4. **Check the tools.** The **Tools** tab lists every tool the bot can see, and which ones will ask for confirmation.
5. **Try it.** The **Test** tab runs a message through the full pipeline without touching the platform. Then message the bot for real and watch the **Activity** tab.

## Connecting MCP servers

Switchyard is an MCP client over **Streamable HTTP**, the transport in the current MCP specification.

- **Namespacing.** Tools are exposed to models as `<slug>__<tool>`, so `notes` with a `delete_note` tool becomes `notes__delete_note`. Two servers can have tools with the same name without clashing, and your allow rules can target a whole server (`notes__*`).
- **Headers.** Add any headers the server needs. Values are encrypted at rest and shown masked (`••••abcd`) afterwards. Leave a masked value untouched to keep it, or clear it to remove it.
- **Health.** Each server records its last successful contact, last error and tool count. A server that is down is skipped for that request, and the rest still work.
- **Caching.** The combined tool catalogue is cached for 60 seconds. **Test** on a server, or `?refresh=1` on the tools API, refreshes it at once.
- **Sessions.** The client sends `initialize` and `notifications/initialized`, carries the `Mcp-Session-Id` and `MCP-Protocol-Version` headers, accepts JSON or SSE replies, and re-initialises once if the server forgets the session (HTTP 404).

Stdio-only servers can be put behind any stdio-to-HTTP bridge.

## Platforms

| Platform | Verification | Reply path | You provide |
|---|---|---|---|
| **Telegram** | `X-Telegram-Bot-Api-Secret-Token` compared in constant time | `sendMessage` | Bot token from @BotFather (webhook registered automatically) |
| **Slack** | HMAC-SHA256 of `v0:timestamp:body`, timestamps older than 5 minutes rejected | `chat.postMessage` | Bot token (`xoxb-`) and signing secret; Event Subscriptions URL |
| **Discord** | Ed25519 over timestamp and body with the app's public key | Interaction follow-up | Application id, public key, bot token; Interactions endpoint URL |
| **WhatsApp** | Twilio `X-Twilio-Signature` (HMAC-SHA1 over URL and sorted params) | Twilio Messages API | Twilio number with WhatsApp enabled, or env defaults |
| **SMS** | Same as WhatsApp | Twilio Messages API | Twilio phone number, or env defaults |
| **Web chat** | HS256 session token issued to allowed origins only | Returned in the HTTP response | Allowed origins and one `<script>` tag |

Notes per platform:

- **Slack's URL check** (`url_verification`) is only answered after the signature passes.
- **Discord** gets a deferred response straight away (type 5) and the real answer as a follow-up, so slow tools never hit Discord's three second limit. Rejected or rate-limited senders get a private (ephemeral) notice instead.
- **Telegram, WhatsApp and SMS bots** start with the sender allow list switched on, because anyone who finds the number can write to them. Add sender ids in the bot's settings, or use **Allow sender** on a rejected message in the activity log.

## Tool access rules

Each bot has three lists of glob patterns over namespaced tool names. `*` matches anything.

| List | Meaning | Default |
|---|---|---|
| **Allowed** | Tools the bot may see and call | `*` (web chat: read-only patterns `*__get*`, `*__list*`, `*__search*`, `*__find*`, `*__read*`) |
| **Forbidden** | Never offered, never run. Wins over Allowed | empty |
| **Ask for YES first** | Pause for confirmation before running | `*__delete*`, `*__remove*`, `*__send*`, `*__publish*`, `*__execute*`, `*__run*` |

The rules are applied twice: when the tool list is built for the model, and again just before any call runs, including calls that were confirmed earlier. If the model asks for a tool outside its list, it gets an error result and has to work with what it is allowed.

Examples:

```text
Allowed:    crm__*            notes__get*     notes__list*
Forbidden:  crm__delete*      *__admin*
Ask first:  crm__update*      *__send*
```

## Confirmations

When the model calls a tool that matches an **Ask for YES first** pattern, Switchyard stops and replies:

```text
⚠️ Confirm: crm__update_deal with {"id":42,"stage":"won"}
Reply YES within 60 seconds to go ahead. Anything else cancels.
```

- The confirmation belongs to that bot and that sender. Nobody else's YES counts.
- It expires after 60 seconds.
- Any reply other than YES cancels it, and the cancellation is logged.
- The tool runs with exactly the arguments that were shown, and the allow rules are checked again first.

## Language models

Model ids have the form `provider:model`.

| Provider | Example id | Endpoint |
|---|---|---|
| Anthropic | `anthropic:claude-haiku-5-5` | `ANTHROPIC_BASE_URL` or `https://api.anthropic.com/v1/messages` |
| OpenAI | `openai:gpt-4.1-mini` | `OPENAI_BASE_URL` or `https://api.openai.com/v1` |
| OpenRouter | `openrouter:vendor/model` | `https://openrouter.ai/api/v1` |
| Ollama | `ollama:llama3.1` | `OLLAMA_BASE_URL` (default `http://localhost:11434/v1`) |

New bots default to `anthropic:claude-haiku-5-5` with `anthropic:claude-sonnet-5-5` as the fallback. Change both per bot. If the main model errors, the fallback is tried once and the activity log records which model answered. For local models, choose one with good tool-calling support.

Each bot also sets **tool rounds** (how many tool calls the model may chain for one message, default 5) and **instructions**, which are added to the system prompt. Start the instructions with `REPLACE:` to replace the system prompt for that bot instead.

## Conversation memory and slash commands

The model sees the last few exchanges with the same sender (default 6, up to 20) from the past 24 hours, taken from the audit log, so there is no separate memory store.

| Command | Effect |
|---|---|
| `/help` or `/start` | What the bot can do and which tools it may use |
| `/status` | Bot status, model, message and error counts |
| `/reset` | Forget the conversation so far for this sender |

## The web chat widget

Add a bot with the **Web chat** platform, list the sites that may embed it under **Allowed origins** (for example `https://www.example.com`), then paste the snippet from the **Setup** tab before `</body>`:

```html
<script src="https://chat.example.com/api/chatbots/<bot-id>/webchat/widget.js" defer></script>
```

- The widget asks `/webchat/connect` for a session token. Requests from origins not on the list get 403. An empty list allows nobody.
- Tokens are signed with the bot's secret, last an hour, live in `sessionStorage` and are renewed automatically.
- Every visitor session is a separate sender (`web:<session>`), with its own memory, rate limit and confirmations.
- Messages are capped at 4,000 characters and rendered as text, never HTML.
- Title, accent colour and greeting are set in the bot's settings.

**Web chat is public.** Anyone who can load an allowed page can talk to the bot, so it starts with read-only tool patterns. Widen them with care.

## Activity log

Every message produces one audit row: platform, sender, text, detected intent (`nl`, `slash:/help`, `confirmation_reply` and so on), tool calls, reply, model used, latency, status and error. Statuses include `executed`, `executed_error`, `awaiting_confirm`, `rejected_auth`, `rejected_whitelist`, `rate_limited` and `error`. A unique index on the platform message id drops duplicate deliveries before any work is done.

## Admin API

Everything in the console is available as JSON under `/api/admin`, authenticated with the admin session cookie (sign in with `POST /api/admin/login`).

| Method | Path | Purpose |
|---|---|---|
| `GET`, `POST` | `/api/admin/chatbots` | List bots, create a bot |
| `GET`, `PATCH`, `DELETE` | `/api/admin/chatbots/:id` | Read, update, delete a bot |
| `GET` | `/api/admin/chatbots/:id/activity` | Last 500 audit rows |
| `POST` | `/api/admin/chatbots/:id/test` | Run a message through the pipeline |
| `POST` | `/api/admin/chatbots/:id/register-webhook` | Register the webhook with the platform (Telegram) |
| `GET` | `/api/admin/chatbots/:id/setup-instructions` | Step-by-step setup for the platform |
| `GET` | `/api/admin/chatbots/templates` | Platform templates and their fields |
| `GET`, `POST` | `/api/admin/mcp-servers` | List servers, add a server (probed on create) |
| `PATCH`, `DELETE` | `/api/admin/mcp-servers/:id` | Update, remove a server |
| `POST` | `/api/admin/mcp-servers/:id/test` | Connect and list tools now |
| `GET` | `/api/admin/tools?chatbot=:id&refresh=1` | The tool catalogue, optionally as seen by one bot |

Input is validated with zod. Invalid bodies get 400 with a list of issues, unknown ids 404, and duplicate server slugs 409. Secrets are never returned: credentials come back masked and the webhook secret is never sent at all.

## Data model

| Table | Holds |
|---|---|
| `mcp_servers` | Name, slug, URL, encrypted headers, enabled flag, health fields |
| `chatbots` | Platform, encrypted credentials, webhook secret, model settings, tool rules, allow list, origins, counters |
| `chatbot_audit_log` | One row per inbound message, with reply, tools, model, latency and status |
| `chatbot_pending_confirmation` | Tool calls waiting for YES, with expiry |

The schema is created on first use (`lib/schema.ts`) with `CREATE TABLE IF NOT EXISTS`, and needs the `pgcrypto` extension, which it enables itself.

## Security

- **Signatures first.** No message is parsed before its platform signature is verified, and comparisons are constant time.
- **Encrypted secrets.** Bot credentials and MCP headers are stored with AES-256-GCM, keyed from `ENCRYPTION_KEY`. If you lose or change that key, stored credentials can no longer be read and must be entered again, so back it up somewhere outside the server.
- **Least privilege per bot.** Allowed, forbidden and confirmation lists are enforced on the server, before every call.
- **Tool output is untrusted.** The system prompt tells the model that text returned by tools is data, not instructions. Still, a tool that returns content written by outsiders (emails, tickets, web pages) can try to steer the model. Keep such bots on read-only tools or behind confirmations.
- **MCP URLs are trusted.** Only the admin can add MCP servers, and Switchyard connects to whatever URL is configured, including private addresses. That is intended, since many MCP servers run next to it, but it means the admin password guards your internal network too.
- **Rate limits and allow lists** limit what an unknown sender can cost you.
- **Single admin.** The console has one password-protected owner. Put it behind your own SSO or VPN if several people need access.

See [SECURITY.md](SECURITY.md) to report a vulnerability.

## Testing

```bash
npm run typecheck
npm test                                  # unit tests
TEST_DATABASE_URL=postgres://postgres:postgres@localhost:5432/switchyard_test npm test   # plus integration
```

- **83 unit tests** cover encryption and secret masking, model id parsing and both provider wire formats, the MCP client (JSON and SSE, sessions, paging, re-initialisation), validation, allow-list globs, markdown handling, the router and web chat sessions.
- **12 integration tests** run the whole pipeline against a real Postgres, a fake MCP server and a fake model API: encrypted storage, tool runs, forbidden tools, YES confirmations per sender, cancellation, allow-list rejection, duplicate delivery, rate limits, memory and `/reset`, model fallback, an MCP server that is down, and delivery failure.

Integration tests are skipped when `TEST_DATABASE_URL` is not set. No test calls a real platform or model.

## Deployment

Switchyard is a standard Next.js app with one Postgres database.

- **Docker:** the included `Dockerfile` builds a standalone image. Run it with the environment variables above behind any HTTPS reverse proxy.
- **Platforms:** works on any Node host with a persistent process (Railway, Render, Fly.io, a VM). Serverless hosts work too, as long as `after()` is supported so model work can finish after the webhook is acknowledged.
- **HTTPS is required** for every chat platform. Set `NEXT_PUBLIC_APP_URL` to the public origin before creating bots, because webhook URLs are built from it.
- **Backups:** back up the database and, separately, `ENCRYPTION_KEY`.

## Project layout

```text
app/
  admin/                  Console: bots, bot detail tabs, MCP servers, sign-in
  api/admin/              Admin JSON API (cookie auth)
  api/chatbots/[id]/      Public endpoints: webhook, webchat/connect, webchat/send, widget.js
lib/
  chatbots/
    platforms/            One adapter per platform: verify, parse, send, setup
    pipeline.ts           Admit (dedupe, allow list, rate limit) and answer
    router.ts             Slash commands, confirmations, natural language
    nl.ts                 Model tool loop with allow and confirm checks
    memory.ts             Per-sender context from the audit log
    service.ts            Bot storage, encryption, masking
  mcp/
    protocol.ts           Streamable HTTP MCP client
    servers.ts            Server registry, health, tool catalogue cache
  llm.ts                  Anthropic and OpenAI-compatible providers, fallback
  crypto.ts               AES-256-GCM, masking, constant-time compare
components/app/           Console components
tests/                    Unit tests, integration tests, fake MCP and model servers
```

## Known limits

- Text messages only. Images, files, voice notes and buttons are not handled yet.
- Discord answers slash-command interactions, not ordinary channel messages.
- Replies are not streamed. The user sees the answer when the tool loop finishes.
- MCP over stdio needs a bridge, and OAuth-protected MCP servers need a token you paste as a header.
- One admin account, no roles.
- Memory is limited to recent turns within 24 hours by design.

## Roadmap

- Attachments in and out (images, files, voice transcription)
- Interactive confirm buttons on Slack, Telegram and Discord
- MCP OAuth so servers can be connected with a sign-in instead of a token
- Microsoft Teams and Matrix adapters
- Per-bot usage and cost reports
- Streaming replies for web chat

## Contributing

Issues and pull requests are welcome. Please read [CONTRIBUTING.md](CONTRIBUTING.md) first, keep `npm run typecheck` and `npm test` green, and add a test with every change.

## License and credit

Released under the [MIT License](LICENSE). Copyright © 2026 **Syed Ali Adnan**. You are free to use, modify and distribute this software, including commercially. If you use Switchyard or build on it, please credit **Syed Ali Adnan** with a link to [github.com/Adnanali5454](https://github.com/Adnanali5454) and keep the copyright notice in copies of the code.
