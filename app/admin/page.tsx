"use client"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { useCallback, useEffect, useMemo, useState } from "react"
import { AlertTriangle, Bot as BotIcon, MessageSquare, Plus, Server } from "lucide-react"
import { toast } from "sonner"

import { api, timeAgo } from "@/components/app/api"
import { type Bot, type McpServer, PLATFORM_LABEL, STATUS_TONE, type Template, linesToList } from "@/components/app/types"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Skeleton } from "@/components/ui/skeleton"
import { Switch } from "@/components/ui/switch"
import { Textarea } from "@/components/ui/textarea"
import { cn } from "@/lib/utils"

export default function BotsPage() {
  const [bots, setBots] = useState<Bot[] | null>(null)
  const [servers, setServers] = useState<McpServer[]>([])
  const [templates, setTemplates] = useState<Template[]>([])
  const [creating, setCreating] = useState(false)

  const load = useCallback(async () => {
    try {
      const [b, s, t] = await Promise.all([
        api<{ chatbots: Bot[] }>("/api/admin/chatbots"),
        api<{ servers: McpServer[] }>("/api/admin/mcp-servers"),
        api<{ templates: Template[] }>("/api/admin/chatbots/templates"),
      ])
      setBots(b.chatbots)
      setServers(s.servers)
      setTemplates(t.templates)
    } catch (err) {
      toast.error((err as Error).message)
      setBots([])
    }
  }, [])
  useEffect(() => {
    load()
  }, [load])

  const totals = useMemo(() => {
    const list = bots ?? []
    return {
      bots: list.length,
      active: list.filter((b) => b.status === "active").length,
      messages: list.reduce((n, b) => n + b.message_count, 0),
      errors: list.reduce((n, b) => n + b.error_count, 0),
    }
  }, [bots])

  const enabledServers = servers.filter((s) => s.enabled)

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Bots</h1>
          <p className="text-sm text-muted-foreground">
            Each bot connects one chat platform to the tools of your MCP servers.
          </p>
        </div>
        <Button onClick={() => setCreating(true)} disabled={templates.length === 0}>
          <Plus className="size-4" /> New bot
        </Button>
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Bots" value={totals.bots} />
        <Stat label="Active" value={totals.active} />
        <Stat label="Messages handled" value={totals.messages} />
        <Stat label="Errors" value={totals.errors} tone={totals.errors > 0 ? "warn" : undefined} />
      </div>

      {bots !== null && enabledServers.length === 0 && (
        <Alert>
          <Server className="size-4" />
          <AlertTitle>No MCP server connected yet</AlertTitle>
          <AlertDescription>
            Bots can chat without tools, but they become useful once they can call some.{" "}
            <Link href="/admin/servers" className="font-medium underline underline-offset-4">
              Add an MCP server
            </Link>
            .
          </AlertDescription>
        </Alert>
      )}

      {bots === null ? (
        <div className="grid gap-3 md:grid-cols-2">
          {[0, 1].map((i) => (
            <Skeleton key={i} className="h-32 rounded-xl" />
          ))}
        </div>
      ) : bots.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center gap-3 py-14 text-center">
            <BotIcon className="size-10 text-muted-foreground" />
            <div>
              <p className="font-medium">No bots yet</p>
              <p className="text-sm text-muted-foreground">
                Create one for Telegram, Slack, Discord, WhatsApp, SMS or your own website.
              </p>
            </div>
            <Button onClick={() => setCreating(true)}>
              <Plus className="size-4" /> Create your first bot
            </Button>
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {bots.map((b) => (
            <Link key={b.id} href={`/admin/bots/${b.id}`} className="group">
              <Card className="h-full transition-shadow group-hover:shadow-md">
                <CardContent className="space-y-3 p-5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate font-medium">{b.name}</p>
                      <p className="truncate text-sm text-muted-foreground">{b.description || PLATFORM_LABEL[b.platform]}</p>
                    </div>
                    <Badge variant="outline" className="shrink-0 gap-1.5">
                      <span className={cn("size-1.5 rounded-full", STATUS_TONE[b.status])} />
                      {b.status}
                    </Badge>
                  </div>
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
                    <span className="font-medium text-foreground">{PLATFORM_LABEL[b.platform]}</span>
                    <span className="inline-flex items-center gap-1">
                      <MessageSquare className="size-3" /> {b.message_count}
                    </span>
                    {b.error_count > 0 && (
                      <span className="inline-flex items-center gap-1 text-amber-600">
                        <AlertTriangle className="size-3" /> {b.error_count}
                      </span>
                    )}
                    <span>last message {timeAgo(b.last_message_at)}</span>
                  </div>
                  <p className="truncate font-mono text-xs text-muted-foreground">{b.model_id}</p>
                </CardContent>
              </Card>
            </Link>
          ))}
        </div>
      )}

      <CreateBotDialog open={creating} onOpenChange={setCreating} templates={templates} />
    </div>
  )
}

function Stat({ label, value, tone }: { label: string; value: number; tone?: "warn" }) {
  return (
    <Card>
      <CardContent className="p-4">
        <p className="text-xs text-muted-foreground">{label}</p>
        <p className={cn("mt-1 text-2xl font-semibold tabular-nums", tone === "warn" && "text-amber-600")}>
          {value.toLocaleString()}
        </p>
      </CardContent>
    </Card>
  )
}

function CreateBotDialog({
  open,
  onOpenChange,
  templates,
}: {
  open: boolean
  onOpenChange: (v: boolean) => void
  templates: Template[]
}) {
  const router = useRouter()
  const [platform, setPlatform] = useState<Template["platform"] | null>(null)
  const [name, setName] = useState("")
  const [auth, setAuth] = useState<Record<string, string>>({})
  const [origins, setOrigins] = useState("")
  const [autoRegister, setAutoRegister] = useState(true)
  const [saving, setSaving] = useState(false)
  const template = templates.find((t) => t.platform === platform)

  useEffect(() => {
    if (!open) {
      setPlatform(null)
      setName("")
      setAuth({})
      setOrigins("")
    }
  }, [open])

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (!template) return
    setSaving(true)
    try {
      const res = await api<{ chatbot: Bot; registration: { ok: boolean; error?: string } | null }>("/api/admin/chatbots", {
        method: "POST",
        json: {
          name,
          platform: template.platform,
          auth,
          allowed_origins: template.platform === "webchat" ? linesToList(origins) : [],
          auto_register_webhook: template.platform === "telegram" ? autoRegister : false,
        },
      })
      if (res.registration && !res.registration.ok) {
        toast.warning(`Bot created, but webhook registration failed: ${res.registration.error ?? "unknown error"}`)
      } else {
        toast.success("Bot created")
      }
      onOpenChange(false)
      router.push(`/admin/bots/${res.chatbot.id}?tab=setup`)
    } catch (err) {
      toast.error((err as Error).message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[calc(100vh-4rem)] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{template ? `New ${template.label} bot` : "New bot"}</DialogTitle>
          <DialogDescription>
            {template ? template.description : "Pick the platform people will chat on."}
          </DialogDescription>
        </DialogHeader>
        {!template ? (
          <div className="grid grid-cols-2 gap-2">
            {templates.map((t) => (
              <button
                key={t.platform}
                type="button"
                onClick={() => setPlatform(t.platform)}
                className="rounded-lg border p-3 text-left transition-colors hover:border-primary hover:bg-muted/50"
              >
                <span className="text-xl" aria-hidden>
                  {t.icon}
                </span>
                <p className="mt-1 text-sm font-medium">{t.label}</p>
                <p className="line-clamp-2 text-xs text-muted-foreground">{t.description}</p>
              </button>
            ))}
          </div>
        ) : (
          <form onSubmit={submit} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="bot-name">Name</Label>
              <Input id="bot-name" value={name} onChange={(e) => setName(e.target.value)} required maxLength={120} placeholder="Ops assistant" />
            </div>
            {template.fields.map((f) => (
              <div key={f.key} className="space-y-1.5">
                <Label htmlFor={`f-${f.key}`}>
                  {f.label}
                  {f.required && <span className="text-destructive"> *</span>}
                </Label>
                {f.type === "textarea" ? (
                  <Textarea id={`f-${f.key}`} value={auth[f.key] ?? ""} onChange={(e) => setAuth({ ...auth, [f.key]: e.target.value })} required={f.required} placeholder={f.placeholder} />
                ) : (
                  <Input
                    id={`f-${f.key}`}
                    type={f.type === "password" ? "password" : "text"}
                    autoComplete="off"
                    value={auth[f.key] ?? ""}
                    onChange={(e) => setAuth({ ...auth, [f.key]: e.target.value })}
                    required={f.required}
                    placeholder={f.placeholder}
                  />
                )}
                {f.helpText && <p className="text-xs text-muted-foreground">{f.helpText}</p>}
              </div>
            ))}
            {template.platform === "webchat" && (
              <div className="space-y-1.5">
                <Label htmlFor="origins">
                  Allowed origins<span className="text-destructive"> *</span>
                </Label>
                <Textarea id="origins" value={origins} onChange={(e) => setOrigins(e.target.value)} placeholder={"https://www.example.com\nhttp://localhost:3000"} required />
                <p className="text-xs text-muted-foreground">One per line. Only these sites can open a chat session.</p>
              </div>
            )}
            {template.platform === "telegram" && (
              <label className="flex items-center justify-between gap-3 rounded-lg border p-3 text-sm">
                <span>Register the webhook with Telegram now</span>
                <Switch checked={autoRegister} onCheckedChange={setAutoRegister} />
              </label>
            )}
            <DialogFooter className="gap-2">
              <Button type="button" variant="ghost" onClick={() => setPlatform(null)}>
                Back
              </Button>
              <Button type="submit" disabled={saving}>
                {saving ? "Creating..." : "Create bot"}
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  )
}
