/**
 * A stand-in for the Anthropic Messages API. Each request is handed to a
 * script function that returns the content blocks to answer with.
 */
import http from "node:http"
import type { AddressInfo } from "node:net"

export type Block = { type: "text"; text: string } | { type: "tool_use"; id: string; name: string; input: unknown }

export interface FakeLlm {
  url: string
  requests: Array<{ model: string; messages: any[]; tools?: Array<{ name: string }>; system?: string }>
  script: (req: FakeLlm["requests"][number]) => Block[] | { status: number }
  close(): Promise<void>
}

export async function startFakeLlm(): Promise<FakeLlm> {
  const fake: FakeLlm = {
    url: "",
    requests: [],
    script: () => [{ type: "text", text: "ok" }],
    close: async () => {},
  }
  const server = http.createServer((req, res) => {
    let body = ""
    req.on("data", (c) => (body += c))
    req.on("end", () => {
      const parsed = JSON.parse(body)
      fake.requests.push(parsed)
      const out = fake.script(parsed)
      if (!Array.isArray(out)) {
        res.writeHead(out.status, { "Content-Type": "application/json" }).end('{"error":"scripted failure"}')
        return
      }
      res.writeHead(200, { "Content-Type": "application/json" })
      res.end(JSON.stringify({ model: parsed.model, content: out, usage: { input_tokens: 1, output_tokens: 1 } }))
    })
  })
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve))
  fake.url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
  fake.close = () => new Promise((resolve) => server.close(() => resolve()))
  return fake
}
