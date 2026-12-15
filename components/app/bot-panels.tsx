"use client"
import { Fragment, useCallback, useEffect, useState } from "react"
import { ChevronDown, ChevronRight, RefreshCw, Send, UserPlus } from "lucide-react"
import { toast } from "sonner"

import { api, timeAgo } from "@/components/app/api"
import type { ActivityRow, Bot } from "@/components/app/types"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Skeleton } from "@/components/ui/skeleton"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Textarea } from "@/components/ui/textarea"
import { cn } from "@/lib/utils"

// ---------------------------------------------------------------- tools

interface ToolRow {
  name: string
  server: string
  description: string
  allowed?: boolean
  needs_confirmation?: boolean
}

export function BotTools({ bot }: { bot: Bot }) {
  const [rows, setRows] = useState<ToolRow[] | null>(null)
  const [errors, setErrors] = useState<string[]>([])
  const [query, setQuery] = useState("")

  const load = useCallback(
    async (refresh = false) => {
      setRows(null)
      try {
        const res = await api<{ tools: ToolRow[]; errors: string[] }>(
          `/api/admin/tools?chatbot=${bot.id}${refresh ? "&refresh=1" : ""}`,
        )
        setRows(res.tools)
        setErrors(res.errors)
      } catch (err) {
        toast.error((err as Error).message)
        setRows([])
      }
    },
    [bot.id],
  )
  useEffect(() => {
    load()
  }, [load, bot.allowed_tools, bot.forbidden_tools, bot.require_confirm_patterns])

  const q = query.trim().toLowerCase()
  const visible = (rows ?? []).filter((t) => !q || t.name.toLowerCase().includes(q) || t.description.toLowerCase().includes(q))
  const allowed = (rows ?? []).filter((t) => t.allowed).length

  return (
    <Card>
      <CardHeader className="flex flex-row items-start justify-between gap-4 space-y-0">
        <div>
          <CardTitle className="text-base">Tools this bot can see</CardTitle>
          <CardDescription>
            {rows ? `${allowed} of ${rows.length} tools allowed by the rules in Settings.` : "Loading the catalogue..."}
          </CardDescription>
        </div>
        <Button variant="outline" size="sm" onClick={() => load(true)}>
          <RefreshCw className="size-4" /> Refresh
        </Button>
      </CardHeader>
      <CardContent className="space-y-3">
        {errors.map((e) => (
          <p key={e} className="rounded-md bg-amber-50 px-3 py-2 text-xs text-amber-800">
            Server unavailable: {e}
          </p>
        ))}
        <Input placeholder="Filter tools" value={query} onChange={(e) => setQuery(e.target.value)} className="max-w-xs" />
        {rows === null ? (
          <Skeleton className="h-40" />
        ) : rows.length === 0 ? (
          <p className="py-8 text-center text-sm text-muted-foreground">No tools yet. Add an MCP server first.</p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Tool</TableHead>
                <TableHead className="hidden md:table-cell">Description</TableHead>
                <TableHead className="text-right">Access</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {visible.map((t) => (
                <TableRow key={t.name} className={cn(!t.allowed && "opacity-50")}>
                  <TableCell className="font-mono text-xs">{t.name}</TableCell>
                  <TableCell className="hidden max-w-md truncate text-xs text-muted-foreground md:table-cell" title={t.description}>
                    {t.description}
                  </TableCell>
                  <TableCell className="text-right">
                    {!t.allowed ? (
                      <Badge variant="outline">blocked</Badge>
                    ) : t.needs_confirmation ? (
                      <Badge className="bg-amber-500 hover:bg-amber-500">asks YES</Badge>
                    ) : (
                      <Badge className="bg-emerald-600 hover:bg-emerald-600">allowed</Badge>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </CardContent>
    </Card>
  )
}

// ----------------------------------------------------------------- test

interface TestResult {
  reply: string
  intent: string
  status: string
  latency_ms: number
  tool_calls: Array<{ tool_name: string; status: string; latency_ms: number }>
}

export function BotTest({ bot }: { bot: Bot }) {
  const [sender, setSender] = useState(bot.authorized_users[0]?.platform_user_id ?? "admin-test")
  const [text, setText] = useState("")
  const [busy, setBusy] = useState(false)
  const [results, setResults] = useState<Array<{ text: string; result: TestResult }>>([])

  async function run(e: React.FormEvent) {
    e.preventDefault()
    if (!text.trim()) return
    setBusy(true)
    try {
      const res = await api<TestResult>(`/api/admin/chatbots/${bot.id}/test`, {
        method: "POST",
        json: { sender_id: sender, text },
      })
      setResults((r) => [{ text, result: res }, ...r])
      setText("")
    } catch (err) {
      toast.error((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)]">
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Send a test message</CardTitle>
          <CardDescription>
            Runs the real pipeline (confirmations, slash commands, tools) without posting to the platform. Tool calls are
            real.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={run} className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="sender">Sender id</Label>
              <Input id="sender" value={sender} onChange={(e) => setSender(e.target.value)} required className="font-mono text-sm" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="msg">Message</Label>
              <Textarea id="msg" rows={4} value={text} onChange={(e) => setText(e.target.value)} placeholder="What can you do?" />
            </div>
            <Button type="submit" disabled={busy || !text.trim()}>
              <Send className="size-4" /> {busy ? "Thinking..." : "Send"}
            </Button>
          </form>
        </CardContent>
      </Card>
      <div className="space-y-3">
        {results.length === 0 && (
          <p className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">
            Replies show up here. Try /help first.
          </p>
        )}
        {results.map(({ text: sent, result }, i) => (
          <Card key={results.length - i}>
            <CardContent className="space-y-3 p-4 text-sm">
              <p className="ml-auto w-fit max-w-[85%] rounded-2xl bg-primary px-3 py-2 text-primary-foreground">{sent}</p>
              <p className="w-fit max-w-[95%] whitespace-pre-wrap rounded-2xl border bg-muted/40 px-3 py-2">{result.reply}</p>
              <div className="flex flex-wrap gap-2 text-xs text-muted-foreground">
                <Badge variant="outline">{result.status}</Badge>
                <span>{result.intent}</span>
                <span>{result.latency_ms} ms</span>
                {result.tool_calls.map((t, j) => (
                  <span key={j} className={cn("font-mono", t.status === "error" && "text-destructive")}>
                    {t.tool_name} ({t.latency_ms} ms)
                  </span>
                ))}
              </div>
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  )
}

// ------------------------------------------------------------- activity

const STATUS_STYLE: Record<string, string> = {
  executed: "bg-emerald-600 hover:bg-emerald-600",
  awaiting_confirm: "bg-amber-500 hover:bg-amber-500",
  executed_error: "bg-destructive hover:bg-destructive",
  rejected_whitelist: "bg-zinc-500 hover:bg-zinc-500",
  rejected_auth: "bg-zinc-500 hover:bg-zinc-500",
  rate_limited: "bg-zinc-500 hover:bg-zinc-500",
  received: "bg-sky-600 hover:bg-sky-600",
}

export function BotActivity({ bot, onAllowSender }: { bot: Bot; onAllowSender: () => void }) {
  const [rows, setRows] = useState<ActivityRow[] | null>(null)
  const [open, setOpen] = useState<string | null>(null)

  const load = useCallback(async () => {
    try {
      setRows((await api<{ activity: ActivityRow[] }>(`/api/admin/chatbots/${bot.id}/activity?limit=100`)).activity)
    } catch (err) {
      toast.error((err as Error).message)
      setRows([])
    }
  }, [bot.id])
  useEffect(() => {
    load()
  }, [load])

  async function allow(row: ActivityRow) {
    if (!row.sender_id) return
    try {
      await api(`/api/admin/chatbots/${bot.id}`, {
        method: "PATCH",
        json: {
          authorized_users: [
            ...bot.authorized_users,
            { platform_user_id: row.sender_id, display_name: row.sender_display_name ?? "", role: "user" },
          ],
        },
      })
      toast.success(`${row.sender_display_name || row.sender_id} can now use the bot`)
      onAllowSender()
    } catch (err) {
      toast.error((err as Error).message)
    }
  }

  const allowedIds = new Set(bot.authorized_users.map((u) => u.platform_user_id))

  return (
    <Card>
      <CardHeader className="flex flex-row items-start justify-between gap-4 space-y-0">
        <div>
          <CardTitle className="text-base">Recent activity</CardTitle>
          <CardDescription>Every inbound message, including rejected ones. Click a row for details.</CardDescription>
        </div>
        <Button variant="outline" size="sm" onClick={load}>
          <RefreshCw className="size-4" /> Refresh
        </Button>
      </CardHeader>
      <CardContent>
        {rows === null ? (
          <Skeleton className="h-40" />
        ) : rows.length === 0 ? (
          <p className="py-8 text-center text-sm text-muted-foreground">No messages yet.</p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-6" />
                <TableHead>When</TableHead>
                <TableHead>From</TableHead>
                <TableHead>Message</TableHead>
                <TableHead className="text-right">Status</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((r) => (
                <Fragment key={r.id}>
                  <TableRow className="cursor-pointer" onClick={() => setOpen(open === r.id ? null : r.id)}>
                    <TableCell>{open === r.id ? <ChevronDown className="size-4" /> : <ChevronRight className="size-4" />}</TableCell>
                    <TableCell className="whitespace-nowrap text-xs text-muted-foreground">{timeAgo(r.received_at)}</TableCell>
                    <TableCell className="max-w-[10rem] truncate text-xs">
                      {r.sender_display_name || <span className="font-mono">{r.sender_id ?? "unknown"}</span>}
                    </TableCell>
                    <TableCell className="max-w-xs truncate text-sm">{r.raw_text ?? ""}</TableCell>
                    <TableCell className="text-right">
                      <Badge className={STATUS_STYLE[r.status] ?? ""}>{r.status.replace(/_/g, " ")}</Badge>
                    </TableCell>
                  </TableRow>
                  {open === r.id && (
                    <TableRow className="bg-muted/30 hover:bg-muted/30">
                      <TableCell />
                      <TableCell colSpan={4} className="space-y-3 py-4 text-sm">
                        {r.status === "rejected_whitelist" && r.sender_id && !allowedIds.has(r.sender_id) && (
                          <Button size="sm" variant="outline" onClick={() => allow(r)}>
                            <UserPlus className="size-4" /> Allow sender {r.sender_id}
                          </Button>
                        )}
                        {r.reply_text && <p className="whitespace-pre-wrap rounded-lg border bg-background p-3">{r.reply_text}</p>}
                        {r.error_message && <p className="text-destructive">{r.error_message}</p>}
                        {r.tool_calls && r.tool_calls.length > 0 && (
                          <ul className="space-y-1 font-mono text-xs">
                            {r.tool_calls.map((t, i) => (
                              <li key={i} className={cn(t.status === "error" && "text-destructive")}>
                                {t.tool_name} · {t.status} · {t.latency_ms} ms
                              </li>
                            ))}
                          </ul>
                        )}
                        <p className="text-xs text-muted-foreground">
                          {[r.detected_intent, r.model_used, r.total_latency_ms != null ? `${r.total_latency_ms} ms` : null, r.sender_id]
                            .filter(Boolean)
                            .join(" · ")}
                        </p>
                      </TableCell>
                    </TableRow>
                  )}
                </Fragment>
              ))}
            </TableBody>
          </Table>
        )}
      </CardContent>
    </Card>
  )
}
