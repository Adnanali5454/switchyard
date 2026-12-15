"use client"
import { useCallback, useEffect, useState } from "react"
import { CheckCircle2, Pencil, Plug, Plus, Trash2, XCircle } from "lucide-react"
import { toast } from "sonner"

import { api, timeAgo } from "@/components/app/api"
import type { McpServer } from "@/components/app/types"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Skeleton } from "@/components/ui/skeleton"
import { Switch } from "@/components/ui/switch"
import { Textarea } from "@/components/ui/textarea"

function headersToText(h: Record<string, string>): string {
  return Object.entries(h)
    .map(([k, v]) => `${k}: ${v}`)
    .join("\n")
}

function textToHeaders(text: string): Record<string, string> {
  const out: Record<string, string> = {}
  for (const line of text.split("\n")) {
    const idx = line.indexOf(":")
    if (idx <= 0) continue
    out[line.slice(0, idx).trim()] = line.slice(idx + 1).trim()
  }
  return out
}

function slugify(name: string): string {
  const s = name.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "")
  return (/^[a-z]/.test(s) ? s : `s_${s}`).slice(0, 24)
}

interface TestResult {
  ok: boolean
  error?: string
  tools: Array<{ name: string; description: string }>
}

export default function ServersPage() {
  const [servers, setServers] = useState<McpServer[] | null>(null)
  const [editing, setEditing] = useState<McpServer | "new" | null>(null)
  const [tested, setTested] = useState<Record<string, TestResult>>({})
  const [testing, setTesting] = useState<string | null>(null)

  const load = useCallback(async () => {
    try {
      setServers((await api<{ servers: McpServer[] }>("/api/admin/mcp-servers")).servers)
    } catch (err) {
      toast.error((err as Error).message)
      setServers([])
    }
  }, [])
  useEffect(() => {
    load()
  }, [load])

  async function test(s: McpServer) {
    setTesting(s.id)
    try {
      const res = await api<TestResult>(`/api/admin/mcp-servers/${s.id}/test`, { method: "POST" })
      setTested((t) => ({ ...t, [s.id]: res }))
      if (res.ok) toast.success(`Connected: ${res.tools.length} tools`)
      else toast.error(res.error ?? "Connection failed")
      load()
    } catch (err) {
      toast.error((err as Error).message)
    } finally {
      setTesting(null)
    }
  }

  async function toggle(s: McpServer, enabled: boolean) {
    try {
      await api(`/api/admin/mcp-servers/${s.id}`, { method: "PATCH", json: { enabled } })
      load()
    } catch (err) {
      toast.error((err as Error).message)
    }
  }

  async function remove(s: McpServer) {
    if (!window.confirm(`Remove "${s.name}"? Its tools disappear from every bot.`)) return
    try {
      await api(`/api/admin/mcp-servers/${s.id}`, { method: "DELETE" })
      toast.success("Server removed")
      load()
    } catch (err) {
      toast.error((err as Error).message)
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">MCP servers</h1>
          <p className="max-w-2xl text-sm text-muted-foreground">
            Tools from every enabled server are offered to the bots as <code className="text-xs">server__tool</code>.
            Each bot then narrows them down with its own allow and confirm rules.
          </p>
        </div>
        <Button onClick={() => setEditing("new")}>
          <Plus className="size-4" /> Add server
        </Button>
      </div>

      {servers === null ? (
        <Skeleton className="h-32 rounded-xl" />
      ) : servers.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center gap-3 py-14 text-center">
            <Plug className="size-10 text-muted-foreground" />
            <div>
              <p className="font-medium">No servers yet</p>
              <p className="max-w-md text-sm text-muted-foreground">
                Point Switchyard at any MCP server that speaks Streamable HTTP: your own API, a SaaS connector, or a
                local tool server.
              </p>
            </div>
            <Button onClick={() => setEditing("new")}>
              <Plus className="size-4" /> Add your first server
            </Button>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-3">
          {servers.map((s) => {
            const result = tested[s.id]
            return (
              <Card key={s.id}>
                <CardContent className="space-y-3 p-5">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <p className="font-medium">{s.name}</p>
                        <Badge variant="outline" className="font-mono text-xs">
                          {s.slug}
                        </Badge>
                        {s.last_error ? (
                          <XCircle className="size-4 text-destructive" aria-label="Last check failed" />
                        ) : s.last_ok_at ? (
                          <CheckCircle2 className="size-4 text-emerald-600" aria-label="Healthy" />
                        ) : null}
                      </div>
                      <p className="truncate font-mono text-xs text-muted-foreground">{s.url}</p>
                      <p className="mt-1 text-xs text-muted-foreground">
                        {s.tool_count} tools · last good check {timeAgo(s.last_ok_at)}
                      </p>
                      {s.last_error && <p className="mt-1 text-xs text-destructive">{s.last_error}</p>}
                    </div>
                    <div className="flex items-center gap-2">
                      <Switch checked={s.enabled} onCheckedChange={(v) => toggle(s, v)} aria-label="Enabled" />
                      <Button variant="outline" size="sm" onClick={() => test(s)} disabled={testing === s.id}>
                        {testing === s.id ? "Testing..." : "Test"}
                      </Button>
                      <Button variant="ghost" size="icon" onClick={() => setEditing(s)} aria-label="Edit">
                        <Pencil className="size-4" />
                      </Button>
                      <Button variant="ghost" size="icon" onClick={() => remove(s)} aria-label="Remove">
                        <Trash2 className="size-4" />
                      </Button>
                    </div>
                  </div>
                  {result?.ok && result.tools.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {result.tools.map((t) => (
                        <Badge key={t.name} variant="secondary" className="font-mono text-xs font-normal" title={t.description}>
                          {t.name}
                        </Badge>
                      ))}
                    </div>
                  )}
                </CardContent>
              </Card>
            )
          })}
        </div>
      )}

      <ServerDialog
        server={editing}
        onClose={() => setEditing(null)}
        onSaved={() => {
          setEditing(null)
          load()
        }}
      />
    </div>
  )
}

function ServerDialog({
  server,
  onClose,
  onSaved,
}: {
  server: McpServer | "new" | null
  onClose: () => void
  onSaved: () => void
}) {
  const isNew = server === "new"
  const [name, setName] = useState("")
  const [slug, setSlug] = useState("")
  const [slugTouched, setSlugTouched] = useState(false)
  const [url, setUrl] = useState("")
  const [headers, setHeaders] = useState("")
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (server && server !== "new") {
      setName(server.name)
      setSlug(server.slug)
      setSlugTouched(true)
      setUrl(server.url)
      setHeaders(headersToText(server.headers))
    } else if (server === "new") {
      setName("")
      setSlug("")
      setSlugTouched(false)
      setUrl("")
      setHeaders("")
    }
  }, [server])

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setSaving(true)
    try {
      const json = { name, slug, url, headers: textToHeaders(headers) }
      if (isNew) {
        const res = await api<{ probe: { ok: boolean; error?: string; tools: number } }>("/api/admin/mcp-servers", {
          method: "POST",
          json,
        })
        if (res.probe.ok) toast.success(`Connected: ${res.probe.tools} tools`)
        else toast.warning(`Saved, but the first connection failed: ${res.probe.error}`)
      } else if (server) {
        await api(`/api/admin/mcp-servers/${server.id}`, { method: "PATCH", json })
        toast.success("Saved")
      }
      onSaved()
    } catch (err) {
      toast.error((err as Error).message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog open={server !== null} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-h-[calc(100vh-4rem)] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{isNew ? "Add MCP server" : "Edit MCP server"}</DialogTitle>
          <DialogDescription>Streamable HTTP endpoint, usually ending in /mcp.</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="s-name">Name</Label>
            <Input
              id="s-name"
              value={name}
              required
              maxLength={80}
              placeholder="Support desk"
              onChange={(e) => {
                setName(e.target.value)
                if (!slugTouched) setSlug(slugify(e.target.value))
              }}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="s-slug">Slug</Label>
            <Input
              id="s-slug"
              value={slug}
              required
              pattern="[a-z][a-z0-9_]{0,23}"
              className="font-mono text-sm"
              onChange={(e) => {
                setSlug(e.target.value)
                setSlugTouched(true)
              }}
            />
            <p className="text-xs text-muted-foreground">
              Prefix for this server&apos;s tools, as in <code>{slug || "slug"}__search</code>. Changing it changes tool
              names in bot rules.
            </p>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="s-url">URL</Label>
            <Input id="s-url" type="url" value={url} required placeholder="https://tools.example.com/mcp" onChange={(e) => setUrl(e.target.value)} className="font-mono text-sm" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="s-headers">Headers</Label>
            <Textarea id="s-headers" rows={3} value={headers} onChange={(e) => setHeaders(e.target.value)} placeholder="Authorization: Bearer your-token" className="font-mono text-sm" />
            <p className="text-xs text-muted-foreground">One per line. Stored encrypted; masked values stay unchanged.</p>
          </div>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? "Saving..." : isNew ? "Add and test" : "Save"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
