import { describe, expect, it } from "vitest"
import { parseCsv, parseCsvObjects } from "./csv"

describe("csv parser", () => {
  it("splits simple rows", () => {
    expect(parseCsv("a,b\n1,2\n")).toEqual([
      ["a", "b"],
      ["1", "2"],
    ])
  })

  it("handles quoted fields with commas and escaped quotes", () => {
    const text = 'name,note\n"Chimney, 90cm","said ""hi"" ok"\n'
    expect(parseCsvObjects(text)).toEqual([
      { name: "Chimney, 90cm", note: 'said "hi" ok' },
    ])
  })

  it("handles CRLF and a missing trailing newline", () => {
    const text = "a,b\r\n1,2\r\n3,4"
    expect(parseCsv(text)).toEqual([
      ["a", "b"],
      ["1", "2"],
      ["3", "4"],
    ])
  })

  it("keeps empty trailing fields", () => {
    expect(parseCsvObjects("a,b,c\nx,,z\n")).toEqual([{ a: "x", b: "", c: "z" }])
  })
})
