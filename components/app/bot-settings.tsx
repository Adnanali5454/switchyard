"use client"
import { useEffect, useState } from "react"
import { toast } from "sonner"

import { api } from "@/components/app/api"
import { type AuthorizedUser, type Bot, type Template, linesToList } from "@/components/app/types"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Switch } from "@/components/ui/switch"
import { Textarea } from "@/components/ui/textarea"

const ROLES = ["owner", "admin", "user", "readonly"] as const

/** "id | name | role" per line */
export function usersToText(users: AuthorizedUser[]): string {
  return users.map((u) => [u.platform_user_id, u.display_name, u.role].join(" | ")).join("\n")
}

export function textToUsers(text: string): AuthorizedUser[] {
  return text
    .split("\n")
    .map((line) => line.split("|").map((s) => s.trim()))
    .filter((parts) => parts[0])
    .map(([id, name, role]) => ({
      platform_user_id: id!,
      display_name: name ?? "",
      role: (ROLES as readonly string[]).includes(role ?? "") ? (role as AuthorizedUser["role"]) : "user",
    }))
}

interface FormState {
  name: string
  description: string
  model_id: string
  fallback_model_id: string
  max_nl_iterations: string
  memory_turns: string
  rate_limit_per_min: string
  personality_override: string
  whitelist_enabled: boolean
  users: string
  auth: Record<string, string>
  allowed_origins: string
  allowed_tools: string
  forbidden_tools: string
  require_confirm_patterns: string
}

function toForm(bot: Bot): FormState {
  return {
    name: bot.name,
    description: bot.description ?? "",
    model_id: bot.model_id,
    fallback_model_id: bot.fallback_model_id ?? "",
    max_nl_iterations: String(bot.max_nl_iterations),
    memory_turns: String(bot.memory_turns),
    rate_limit_per_min: String(bot.rate_limit_per_min),
    personality_override: bot.personality_override ?? "",
    whitelist_enabled: bot.whitelist_enabled,
    users: usersToText(bot.authorized_users),
    auth: { ...bot.auth },
    allowed_origins: bot.allowed_origins.join("\n"),
    allowed_tools: bot.allowed_tools.join("\n"),
    forbidden_tools: bot.forbidden_tools.join("\n"),
    require_confirm_patterns: bot.require_confirm_patterns.join("\n"),
  }
}

export function BotSettings({
  bot,
  template,
  onSaved,
}: {
  bot: Bot
  template: Template | null
  onSaved: (b: Bot) => void
}) {
  const [f, setF] = useState<FormState>(() => toForm(bot))
  const [saving, setSaving] = useState(false)
  useEffect(() => setF(toForm(bot)), [bot])
  const set = <K extends keyof FormState>(k: K, v: FormState[K]) => setF((prev) => ({ ...prev, [k]: v }))
  const isWeb = bot.platform === "webchat"

  async function save(e: React.FormEvent) {
    e.preventDefault()
    setSaving(true)
    try {
      const res = await api<{ chatbot: Bot }>(`/api/admin/chatbots/${bot.id}`, {
        method: "PATCH",
        json: {
          name: f.name,
          description: f.description,
          model_id: f.model_id,
          fallback_model_id: f.fallback_model_id.trim() || null,
          max_nl_iterations: Number(f.max_nl_iterations),
          memory_turns: Number(f.memory_turns),
          rate_limit_per_min: Number(f.rate_limit_per_min),
          personality_override: f.personality_override,
          whitelist_enabled: f.whitelist_enabled,
          authorized_users: textToUsers(f.users),
          auth: f.auth,
          allowed_origins: linesToList(f.allowed_origins),
          allowed_tools: linesToList(f.allowed_tools),
          forbidden_tools: linesToList(f.forbidden_tools),
          require_confirm_patterns: linesToList(f.require_confirm_patterns),
        },
      })
      onSaved(res.chatbot)
      toast.success("Saved")
    } catch (err) {
      toast.error((err as Error).message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <form onSubmit={save} className="grid gap-4 lg:grid-cols-2">
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Basics</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <Field label="Name" id="name">
            <Input id="name" value={f.name} onChange={(e) => set("name", e.target.value)} required maxLength={120} />
          </Field>
          <Field label="Description" id="desc">
            <Input id="desc" value={f.description} onChange={(e) => set("description", e.target.value)} maxLength={500} />
          </Field>
          <Field label="Instructions" id="persona" hint='Added to the default system prompt. Start with "REPLACE:" to replace it instead.'>
            <Textarea id="persona" rows={6} value={f.personality_override} onChange={(e) => set("personality_override", e.target.value)} placeholder="You answer questions about our support queue. Keep replies under 80 words." />
          </Field>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Model</CardTitle>
          <CardDescription>
            provider:model, for example anthropic:claude-haiku-5-5, openai:gpt-4.1-mini, ollama:llama3.1 or
            openrouter:vendor/model.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <Field label="Model" id="model">
            <Input id="model" value={f.model_id} onChange={(e) => set("model_id", e.target.value)} required className="font-mono text-sm" />
          </Field>
          <Field label="Fallback model" id="fallback" hint="Used once if the main model errors. Leave empty for none.">
            <Input id="fallback" value={f.fallback_model_id} onChange={(e) => set("fallback_model_id", e.target.value)} className="font-mono text-sm" />
          </Field>
          <div className="grid grid-cols-3 gap-3">
            <Field label="Tool rounds" id="iter">
              <Input id="iter" type="number" min={1} max={20} value={f.max_nl_iterations} onChange={(e) => set("max_nl_iterations", e.target.value)} />
            </Field>
            <Field label="Memory turns" id="mem">
              <Input id="mem" type="number" min={0} max={20} value={f.memory_turns} onChange={(e) => set("memory_turns", e.target.value)} />
            </Field>
            <Field label="Messages / min" id="rl">
              <Input id="rl" type="number" min={1} max={1000} value={f.rate_limit_per_min} onChange={(e) => set("rate_limit_per_min", e.target.value)} />
            </Field>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Who can talk to it</CardTitle>
          <CardDescription>
            {isWeb
              ? "Web chat is public. Anyone on an allowed site can open a session, so keep its tools read-only."
              : "With the allow list on, only these platform user ids get answers. Rejected senders appear in Activity, ready to add."}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {isWeb ? (
            <Field label="Allowed origins" id="origins" hint="One per line, for example https://www.example.com">
              <Textarea id="origins" rows={3} value={f.allowed_origins} onChange={(e) => set("allowed_origins", e.target.value)} className="font-mono text-sm" />
            </Field>
          ) : (
            <>
              <label className="flex items-center justify-between gap-3 rounded-lg border p-3 text-sm">
                <span>Only answer people on the allow list</span>
                <Switch checked={f.whitelist_enabled} onCheckedChange={(v) => set("whitelist_enabled", v)} />
              </label>
              <Field label="Allow list" id="users" hint="One per line: user id | name | role (owner, admin, user, readonly)">
                <Textarea id="users" rows={4} value={f.users} onChange={(e) => set("users", e.target.value)} placeholder="123456789 | Alex | owner" className="font-mono text-sm" />
              </Field>
            </>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Tool access</CardTitle>
          <CardDescription>
            Globs over tool names (server__tool). * matches anything. Forbidden wins over allowed.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <Field label="Allowed" id="allowed">
            <Textarea id="allowed" rows={3} value={f.allowed_tools} onChange={(e) => set("allowed_tools", e.target.value)} className="font-mono text-sm" />
          </Field>
          <Field label="Forbidden" id="forbidden">
            <Textarea id="forbidden" rows={2} value={f.forbidden_tools} onChange={(e) => set("forbidden_tools", e.target.value)} className="font-mono text-sm" />
          </Field>
          <Field label="Ask for YES first" id="confirm">
            <Textarea id="confirm" rows={3} value={f.require_confirm_patterns} onChange={(e) => set("require_confirm_patterns", e.target.value)} className="font-mono text-sm" />
          </Field>
        </CardContent>
      </Card>

      {template && template.fields.length > 0 && (
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle className="text-base">{isWeb ? "Widget" : "Credentials"}</CardTitle>
            {!isWeb && (
              <CardDescription>Stored encrypted. Masked values stay as they are; type a new value to replace one.</CardDescription>
            )}
          </CardHeader>
          <CardContent className="grid gap-4 md:grid-cols-2">
            {template.fields.map((field) => (
              <Field key={field.key} label={field.label} id={`a-${field.key}`} hint={field.helpText}>
                <Input
                  id={`a-${field.key}`}
                  autoComplete="off"
                  value={f.auth[field.key] ?? ""}
                  placeholder={field.placeholder}
                  onChange={(e) => set("auth", { ...f.auth, [field.key]: e.target.value })}
                  className="font-mono text-sm"
                />
              </Field>
            ))}
          </CardContent>
        </Card>
      )}

      <div className="flex justify-end lg:col-span-2">
        <Button type="submit" disabled={saving}>
          {saving ? "Saving..." : "Save changes"}
        </Button>
      </div>
    </form>
  )
}

function Field({ label, id, hint, children }: { label: string; id: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      {children}
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  )
}
