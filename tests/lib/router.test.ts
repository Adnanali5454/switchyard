import { describe, expect, it } from "vitest"

import { parseSlash } from "@/lib/chatbots/slash/registry"

describe("parseSlash", () => {
  it("parses bare /cmd", () => {
    expect(parseSlash("/help")).toEqual({ command: "/help", args: [], rest: "" })
  })
  it("parses /cmd arg1 arg2", () => {
    expect(parseSlash("/lead abc 123")).toEqual({
      command: "/lead",
      args: ["abc", "123"],
      rest: "abc 123",
    })
  })
  it("strips @BotName suffix from the command", () => {
    expect(parseSlash("/help@MyBot")).toMatchObject({ command: "/help" })
    expect(parseSlash("/queue@MyBot today")).toMatchObject({
      command: "/queue",
      args: ["today"],
    })
  })
  it("lowercases the command", () => {
    expect(parseSlash("/HELP")).toMatchObject({ command: "/help" })
  })
  it("preserves rest with original spacing", () => {
    expect(parseSlash("/note   hello   world")).toMatchObject({
      command: "/note",
      rest: "hello   world",
    })
  })
})
