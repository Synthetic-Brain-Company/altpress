import { describe, expect, it } from "vitest";
import { inlineParams, sqlLiteral } from "./setup.ts";

describe("sqlLiteral", () => {
  it("wraps plain text in single quotes", () => {
    expect(sqlLiteral("kavya@example.test")).toBe("'kavya@example.test'");
  });
  it("doubles a single quote", () => {
    expect(sqlLiteral("O'Brien")).toBe("'O''Brien'");
  });
  it("writes double quotes and percent signs with char()", () => {
    expect(sqlLiteral('a"b')).toBe("'a'||char(34)||'b'");
    expect(sqlLiteral("5%")).toBe("'5'||char(37)||''");
  });
  it("never leaves a double quote or a percent sign", () => {
    expect(sqlLiteral(`{"type":"magic-link","email":"a%b"}`)).not.toMatch(/["%]/);
  });
});

describe("inlineParams", () => {
  it("fills each question mark in order", () => {
    expect(inlineParams("VALUES (?, ?, 5)", ["a", "b"])).toBe("VALUES ('a', 'b', 5)");
  });
  it("does not fill a question mark that is inside a value", () => {
    expect(inlineParams("VALUES (?, ?)", ["what?", "x"])).toBe("VALUES ('what?', 'x')");
  });
});
