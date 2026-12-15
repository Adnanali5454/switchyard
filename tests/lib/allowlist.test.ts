import { describe, expect, it } from "vitest"

import { globMatch, isToolAllowed, matchesAny } from "@/lib/chatbots/allowlist"

describe("globMatch", () => {
  it("matches *", () => {
    expect(globMatch("*", "anything")).toBe(true)
  })
  it("matches exact", () => {
    expect(globMatch("publish_post", "publish_post")).toBe(true)
    expect(globMatch("publish_post", "delete_post")).toBe(false)
  })
  it("matches prefix glob", () => {
    expect(globMatch("publish_*", "publish_post")).toBe(true)
    expect(globMatch("publish_*", "publish_video")).toBe(true)
    expect(globMatch("publish_*", "delete_post")).toBe(false)
  })
  it("matches suffix glob", () => {
    expect(globMatch("*_post", "publish_post")).toBe(true)
    expect(globMatch("*_post", "delete_post")).toBe(true)
    expect(globMatch("*_post", "publish_video")).toBe(false)
  })
})

describe("matchesAny", () => {
  it("returns true if any pattern matches", () => {
    expect(matchesAny("delete_post", ["get_*", "delete_*"])).toBe(true)
  })
  it("returns false if no pattern matches", () => {
    expect(matchesAny("send_email", ["get_*", "list_*"])).toBe(false)
  })
})

describe("isToolAllowed", () => {
  it("allows when allowed is *", () => {
    expect(isToolAllowed("delete_post", ["*"], [])).toBe(true)
  })
  it("forbidden overrides allowed", () => {
    expect(isToolAllowed("delete_post", ["*"], ["delete_*"])).toBe(false)
  })
  it("denies when not in allowed", () => {
    expect(isToolAllowed("send_email", ["get_*"], [])).toBe(false)
  })
  it("allows when in allowed and not in forbidden", () => {
    expect(isToolAllowed("get_pipeline", ["get_*"], ["delete_*"])).toBe(true)
  })
  it("denies when in forbidden even if matching allowed", () => {
    expect(isToolAllowed("delete_post", ["delete_*"], ["delete_post"])).toBe(false)
  })
})
