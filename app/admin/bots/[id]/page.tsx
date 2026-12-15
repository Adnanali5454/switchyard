"use client"
import Link from "next/link"
import { useParams, useRouter, useSearchParams } from "next/navigation"
import { Suspense, useCallback, useEffect, useState } from "react"
import { ArrowLeft, Check, Copy, RefreshCw, Trash2 } from "lucide-react"
import { toast } from "sonner"

import { api, timeAgo } from "@/components/app/api"
import { BotSettings } from "@/components/app/bot-settings"
import { BotActivity, BotTest, BotTools } from "@/components/app/bot-panels"
import { type Bot, PLATFORM_LABEL, STATUS_TONE, type Template } from "@/components/app/types"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Skeleton } from "@/components/ui/skeleton"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { cn } from "@/lib/utils"

interface SetupStep {
  title: string
  body: string
  copyable?: string
}

export default function BotPage() {
  return (
    <Suspense fallback={<Skeleton className="h-64 rounded-xl" />}>
      <BotDetail />
    </Suspense>
  )
}

function BotDetail() {
  const { id } = useParams<{ id: string }>()
  const search = useSearchParams()
  const router = useRouter()
  const [bot, setBot] = useState<Bot | null>(null)
  const [template, setTemplate] = useState<Template | null>(null)
  const [missing, setMissing] = useState(false)
  const [tab, setTab] = useState(search.get("tab") ?? "settings")

  const load = useCallback(async () => {
    try {
      const [b, t] = await Promise.all([
        api<{ chatbot: Bot }>(`/api/admin/chatbots/${id}`),
        api<{ templates: Template[] }>("/api/admin/chatbots/templates"),
      ])
      setBot(b.chatbot)
      setTemplate(t.templates.find((x) => x.platform === b.chatbot.platform) ?? null)
    } catch (err) {
      if ((err as Error).message === "not_found") setMissing(true)
      else toast.error((err as Error).message)
    }
  }, [id])
  useEffect(() => {
    load()
  }, [load])

  async function setStatus(status: Bot["status"]) {
    try {
      const res = await api<{ chatbot: Bot }>(`/api/admin/chatbots/${id}`, { method: "PATCH", json: { status } })
      setBot(res.chatbot)
      toast.success(`Bot is now ${status}`)
    } catch (err) {
      toast.error((err as Error).message)
    }
  }

  async function remove() {
    if (!bot || !window.confirm(`Delete "${bot.name}" and its history? This cannot be undone.`)) return
    try {
      await api(`/api/admin/chatbots/${id}`, { method: "DELETE" })
      toast.success("Bot deleted")
      router.push("/admin")
    } catch (err) {
      toast.error((err as Error).message)
    }
  }

  if (missing) {
    return (
      <div className="space-y-4 py-16 text-center">
        <p className="font-medium">This bot does not exist.</p>
        <Button asChild variant="outline">
          <Link href="/admin">Back to bots</Link>
        </Button>
      </div>
    )
  }
  if (!bot) return <Skeleton className="h-64 rounded-xl" />

  return (
    <div className="space-y-6">
      <Link href="/admin" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" /> All bots
      </Link>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="flex items-center gap-3">
            <h1 className="truncate text-2xl font-semibold tracking-tight">{bot.name}</h1>
            <Badge variant="outline">{PLATFORM_LABEL[bot.platform]}</Badge>
          </div>
          <p className="mt-1 text-sm text-muted-foreground">
            {bot.message_count.toLocaleString()} messages, {bot.error_count.toLocaleString()} errors, last message{" "}
            {timeAgo(bot.last_message_at)}
          </p>
          {bot.last_error && (
            <p className="mt-1 max-w-2xl truncate text-xs text-amber-700" title={bot.last_error}>
              Last error ({timeAgo(bot.last_error_at)}): {bot.last_error}
            </p>
          )}
        </div>
        <div className="flex items-center gap-2">
          <Select value={bot.status} onValueChange={(v) => setStatus(v as Bot["status"])}>
            <SelectTrigger className="w-36">
              <span className={cn("mr-2 size-2 rounded-full", STATUS_TONE[bot.status])} />
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="active">Active</SelectItem>
              <SelectItem value="paused">Paused</SelectItem>
              <SelectItem value="disabled">Disabled</SelectItem>
            </SelectContent>
          </Select>
          <Button variant="outline" size="icon" onClick={remove} aria-label="Delete bot">
            <Trash2 className="size-4" />
          </Button>
        </div>
      </div>

      <Tabs value={tab} onValueChange={setTab}>
        <TabsList>
          <TabsTrigger value="settings">Settings</TabsTrigger>
          <TabsTrigger value="setup">Setup</TabsTrigger>
          <TabsTrigger value="tools">Tools</TabsTrigger>
          <TabsTrigger value="test">Test</TabsTrigger>
          <TabsTrigger value="activity">Activity</TabsTrigger>
        </TabsList>
        <TabsContent value="settings" className="mt-4">
          <BotSettings bot={bot} template={template} onSaved={setBot} />
        </TabsContent>
        <TabsContent value="setup" className="mt-4">
          <SetupPanel bot={bot} />
        </TabsContent>
        <TabsContent value="tools" className="mt-4">
          <BotTools bot={bot} />
        </TabsContent>
        <TabsContent value="test" className="mt-4">
          <BotTest bot={bot} />
        </TabsContent>
        <TabsContent value="activity" className="mt-4">
          <BotActivity bot={bot} onAllowSender={load} />
        </TabsContent>
      </Tabs>
    </div>
  )
}

function CopyField({ value }: { value: string }) {
  const [copied, setCopied] = useState(false)
  return (
    <div className="flex items-stretch overflow-hidden rounded-md border bg-muted/40">
      <code className="flex-1 overflow-x-auto whitespace-pre px-3 py-2 text-xs">{value}</code>
      <button
        type="button"
        className="border-l px-3 text-muted-foreground hover:text-foreground"
        aria-label="Copy"
        onClick={async () => {
          await navigator.clipboard.writeText(value)
          setCopied(true)
          setTimeout(() => setCopied(false), 1500)
        }}
      >
        {copied ? <Check className="size-4" /> : <Copy className="size-4" />}
      </button>
    </div>
  )
}

function SetupPanel({ bot }: { bot: Bot }) {
  const [steps, setSteps] = useState<SetupStep[] | null>(null)
  const [registering, setRegistering] = useState(false)

  useEffect(() => {
    api<{ steps: SetupStep[] }>(`/api/admin/chatbots/${bot.id}/setup-instructions`)
      .then((r) => setSteps(r.steps))
      .catch((err) => toast.error((err as Error).message))
  }, [bot.id])

  async function register() {
    setRegistering(true)
    try {
      const res = await api<{ ok: boolean; manual?: boolean; result?: { ok: boolean; error?: string } }>(
        `/api/admin/chatbots/${bot.id}/register-webhook`,
        { method: "POST" },
      )
      if (res.manual) toast.info("This platform is set up by hand; follow the steps below.")
      else if (res.result && !res.result.ok) toast.error(res.result.error ?? "Registration failed")
      else toast.success("Webhook registered")
    } catch (err) {
      toast.error((err as Error).message)
    } finally {
      setRegistering(false)
    }
  }

  return (
    <div className="space-y-4">
      {bot.platform !== "webchat" && bot.webhook_url && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Webhook URL</CardTitle>
            <CardDescription>
              The platform sends messages here. It must be reachable from the internet (set NEXT_PUBLIC_APP_URL).
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <CopyField value={bot.webhook_url} />
            {bot.platform === "telegram" && (
              <Button variant="outline" size="sm" onClick={register} disabled={registering}>
                <RefreshCw className={cn("size-4", registering && "animate-spin")} /> Register with Telegram
              </Button>
            )}
          </CardContent>
        </Card>
      )}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Steps</CardTitle>
        </CardHeader>
        <CardContent>
          {steps === null ? (
            <Skeleton className="h-24" />
          ) : (
            <ol className="space-y-5">
              {steps.map((s, i) => (
                <li key={i} className="flex gap-3">
                  <span className="grid size-6 shrink-0 place-items-center rounded-full bg-primary text-xs font-semibold text-primary-foreground">
                    {i + 1}
                  </span>
                  <div className="min-w-0 flex-1 space-y-2">
                    <p className="font-medium">{s.title}</p>
                    <p className="whitespace-pre-line text-sm text-muted-foreground">{s.body.replace(/\*\*/g, "")}</p>
                    {s.copyable && <CopyField value={s.copyable} />}
                  </div>
                </li>
              ))}
            </ol>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
