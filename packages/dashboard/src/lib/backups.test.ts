import { afterEach, describe, expect, it, vi } from "vitest";
import { describe as describeEntry } from "./activity";
import {
  type BackupList,
  backupDayLabel,
  backupPlan,
  backupStatus,
  backupsApi,
  backupUrl,
} from "./backups";

afterEach(() => vi.unstubAllGlobals());

const NOW = new Date("2026-12-23T12:00:00Z");
const list = (data: BackupList["data"]): BackupList => ({ data, keep: 14, hourUtc: 21 });

describe("backupUrl", () => {
  it("points at the zip for the date, and keeps a bad date from changing the path", () => {
    expect(backupUrl("2026-12-23")).toBe("/api/v1/backups/2026-12-23.zip");
    expect(backupUrl("../x")).toBe("/api/v1/backups/..%2Fx.zip");
  });
});

describe("backupDayLabel", () => {
  it("shows the UTC day in plain words", () => {
    expect(backupDayLabel("2026-12-23")).toBe("Wed, 23 Dec 2026");
    expect(backupDayLabel("2026-01-01")).toBe("Thu, 1 Jan 2026");
  });
});

describe("backupStatus", () => {
  it("says there is no backup yet", () => {
    expect(backupStatus(list([]), NOW)).toContain("No backup yet");
  });

  it("says how old the last backup is, and its size", () => {
    const at = (iso: string) => list([{ date: "2026-12-22", size: 2048, madeAt: iso }]);
    expect(backupStatus(at("2026-12-23T01:00:00Z"), NOW)).toBe(
      "Backups are on. The last one was made in the last day and is 2 KB.",
    );
    expect(backupStatus(at("2026-12-22T01:00:00Z"), NOW)).toContain("1 day ago");
    expect(backupStatus(at("2026-12-19T01:00:00Z"), NOW)).toContain("4 days ago");
  });
});

describe("backupPlan", () => {
  it("says when it runs and how many are kept", () => {
    expect(backupPlan(list([]))).toBe(
      "Made once a night, after 21:00 UTC. The newest 14 are kept in your own R2 storage.",
    );
    expect(backupPlan({ data: [], keep: 7, hourUtc: 3 })).toContain("after 03:00 UTC");
  });
});

describe("backupsApi", () => {
  it("reads the list from the backups route", async () => {
    const fetchMock = vi.fn(
      async () => new Response(JSON.stringify({ data: [], keep: 14, hourUtc: 21 })),
    );
    vi.stubGlobal("fetch", fetchMock);
    await backupsApi.list();
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/v1/backups",
      expect.objectContaining({ credentials: "same-origin" }),
    );
  });
});

describe("the activity log", () => {
  it("has words for the backup entries", () => {
    const entry = { targetId: null, details: {} };
    expect(describeEntry({ ...entry, action: "backup.created" })).toBe("Made the nightly backup");
    expect(describeEntry({ ...entry, action: "backup.failed" })).toContain("failed");
    expect(describeEntry({ ...entry, action: "backup.downloaded" })).toBe("Downloaded a backup");
  });
});
