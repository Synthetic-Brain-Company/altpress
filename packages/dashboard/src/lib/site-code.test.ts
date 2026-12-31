import { describe, expect, it } from "vitest";
import {
  canSaveCode,
  codeChanged,
  codeDiff,
  hasCustomCode,
  idProblem,
  MAX_SITE_CODE_LENGTH,
  needsAcknowledgement,
} from "./site-code";

const EMPTY = { gaId: "", gtmId: "", head: "", bodyStart: "", bodyEnd: "" };

describe("idProblem", () => {
  it("accepts empty and good IDs", () => {
    expect(idProblem("gaId", "")).toBeNull();
    expect(idProblem("gaId", "  ")).toBeNull();
    expect(idProblem("gaId", "G-ABC123XYZ")).toBeNull();
    expect(idProblem("gaId", " G-ABC123XYZ ")).toBeNull();
    expect(idProblem("gtmId", "GTM-ABC123")).toBeNull();
  });
  it("explains a bad ID in plain words", () => {
    for (const bad of ["UA-1234-1", "g-abc123", "G-AB", "G-ABCDEFGHIJKLM", "GTM-ABC123"]) {
      expect(idProblem("gaId", bad)).toContain("G-ABC123XYZ");
    }
    for (const bad of ["GTM-AB", "GTM-ABCDEFGHIJK", "gtm-abc123", "G-ABC123XYZ"]) {
      expect(idProblem("gtmId", bad)).toContain("GTM-ABC123");
    }
    expect(idProblem("gaId", "G-ABCD")).toBeNull();
    expect(idProblem("gaId", "G-ABCDEFGHIJKL")).toBeNull();
    expect(idProblem("gtmId", "GTM-ABCD")).toBeNull();
    expect(idProblem("gtmId", "GTM-ABCDEFGHIJ")).toBeNull();
  });
});

describe("codeDiff and codeChanged", () => {
  it("sends only what changed, trimmed", () => {
    const saved = { ...EMPTY, gaId: "G-ABC123XYZ" };
    expect(codeDiff(saved, { ...saved, head: " <meta> " })).toEqual({ head: "<meta>" });
    expect(codeChanged(saved, saved)).toBe(false);
    expect(codeChanged(saved, { ...saved, gaId: "G-ABC123XYZ  " })).toBe(false);
    expect(codeDiff(saved, { ...saved, gaId: "" })).toEqual({ gaId: "" });
  });
});

describe("hasCustomCode", () => {
  it("is true for any code box, never for an ID", () => {
    expect(hasCustomCode({ ...EMPTY, gaId: "G-ABC123XYZ", gtmId: "GTM-ABC123" })).toBe(false);
    for (const field of ["head", "bodyStart", "bodyEnd"] as const) {
      expect(hasCustomCode({ ...EMPTY, [field]: "x" })).toBe(true);
    }
    expect(hasCustomCode({ ...EMPTY, head: "   " })).toBe(false);
  });
});

describe("needsAcknowledgement and canSaveCode", () => {
  it("asks for a tick only when code is added or changed", () => {
    const saved = { ...EMPTY, head: "<a>" };
    expect(needsAcknowledgement(saved, { ...saved, head: "<b>" })).toBe(true);
    expect(needsAcknowledgement(EMPTY, { ...EMPTY, bodyEnd: "<b>" })).toBe(true);
    expect(needsAcknowledgement(saved, { ...saved, head: "" })).toBe(false);
    expect(needsAcknowledgement(saved, { ...saved, gaId: "G-ABC123XYZ" })).toBe(false);
  });
  it("saves only a real change with good IDs, a fair length and the tick", () => {
    expect(canSaveCode(EMPTY, EMPTY, true)).toBe(false);
    expect(canSaveCode(EMPTY, { ...EMPTY, gaId: "G-ABC123XYZ" }, false)).toBe(true);
    expect(canSaveCode(EMPTY, { ...EMPTY, gaId: "nope" }, true)).toBe(false);
    expect(canSaveCode(EMPTY, { ...EMPTY, gtmId: "nope" }, true)).toBe(false);
    expect(canSaveCode(EMPTY, { ...EMPTY, head: "<a>" }, false)).toBe(false);
    expect(canSaveCode(EMPTY, { ...EMPTY, head: "<a>" }, true)).toBe(true);
    expect(canSaveCode({ ...EMPTY, head: "<a>" }, EMPTY, false)).toBe(true);
    const long = "a".repeat(MAX_SITE_CODE_LENGTH);
    expect(canSaveCode(EMPTY, { ...EMPTY, bodyEnd: long }, true)).toBe(true);
    expect(canSaveCode(EMPTY, { ...EMPTY, bodyEnd: `${long}a` }, true)).toBe(false);
  });
});
