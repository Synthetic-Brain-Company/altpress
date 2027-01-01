import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";
import { SAMPLES_PENDING_KEY, samplesFlagStatement } from "./samples-flag.ts";
import { inlineParams } from "./setup.ts";

describe("the sample content flag (D-151)", () => {
  it("is plain SQL with no double quote and no percent sign, the way the Windows command line needs", () => {
    const { sql, params } = samplesFlagStatement(1_800_000_000_000);
    expect(inlineParams(sql, params)).not.toMatch(/["%?]/);
  });

  it("saves one row in a real settings table, and a second run changes nothing", () => {
    const db = new DatabaseSync(":memory:");
    db.exec(
      "CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL, updated_at INTEGER NOT NULL)",
    );
    const { sql } = samplesFlagStatement(1_800_000_000_000);
    db.exec(sql);
    db.exec(sql);
    expect(db.prepare("SELECT key, value FROM settings").all()).toEqual([
      { key: SAMPLES_PENDING_KEY, value: "true" },
    ]);
    db.close();
  });

  it("uses the name that the app looks for", () => {
    expect(SAMPLES_PENDING_KEY).toBe("samples.pending");
  });
});
