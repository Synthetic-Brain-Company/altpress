import { describe, expect, it } from "vitest";
import { findBadImports, isAllowedLicence } from "./licences.mjs";

describe("isAllowedLicence", () => {
  it("allows common permissive licences", () => {
    for (const l of [
      "MIT",
      "ISC",
      "Apache-2.0",
      "BSD-3-Clause",
      "BSD-2-Clause",
      "CC0-1.0",
      "0BSD",
    ]) {
      expect(isAllowedLicence(l), l).toBe(true);
    }
  });

  it("allows an OR choice when one side is allowed", () => {
    expect(isAllowedLicence("MIT OR Apache-2.0")).toBe(true);
    expect(isAllowedLicence("(MIT OR GPL-2.0-only)")).toBe(true);
  });

  it("rejects licences that do not work with AGPL-3.0, and unknown ones", () => {
    for (const l of ["GPL-2.0-only", "SSPL-1.0", "BUSL-1.1", "UNLICENSED", "Unknown", ""]) {
      expect(isAllowedLicence(l), l).toBe(false);
    }
  });

  it("rejects an AND when one side is not allowed", () => {
    expect(isAllowedLicence("MIT AND GPL-2.0-only")).toBe(false);
  });
});

describe("findBadImports", () => {
  it("finds an import of an AGPL package in an MIT package", () => {
    const src = 'import { x } from "@altpress/core";\nimport y from "@altpress/sdk";';
    expect(findBadImports(src)).toEqual(["@altpress/core"]);
  });

  it("finds require calls and dynamic imports", () => {
    expect(findBadImports('const a = require("@altpress/db");')).toEqual(["@altpress/db"]);
    expect(findBadImports('await import("@altpress/auth");')).toEqual(["@altpress/auth"]);
  });

  it("allows imports of other MIT packages and outside packages", () => {
    expect(
      findBadImports('import a from "@altpress/theme-default"; import b from "hono";'),
    ).toEqual([]);
  });
});
