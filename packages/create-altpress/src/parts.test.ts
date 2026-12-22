import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { parseDatabaseId, parseKvId, parseWorkersDevUrl, type Runner } from "./cf.ts";
import { renderConfig, slugify } from "./config.ts";
import { downloadRelease, type Fetch, latestVersion } from "./download.ts";
import { planOwner } from "./owner.ts";
import { makeSecrets } from "./secrets.ts";

describe("makeSecrets", () => {
  it("makes three different 32-byte keys", () => {
    const secrets = makeSecrets();
    const values = Object.values(secrets);
    expect(new Set(values).size).toBe(3);
    expect(Buffer.from(secrets.MASTER_KEY, "base64")).toHaveLength(32);
    expect(Buffer.from(secrets.FINGERPRINT_KEY, "base64")).toHaveLength(32);
    expect(Buffer.from(secrets.BETTER_AUTH_SECRET, "base64")).toHaveLength(32);
  });

  it("makes new keys every time", () => {
    expect(makeSecrets().MASTER_KEY).not.toBe(makeSecrets().MASTER_KEY);
  });
});

describe("renderConfig", () => {
  const site = {
    name: "altpress-small-print",
    siteUrl: "https://example.test",
    databaseId: "11111111-2222-3333-4444-555555555555",
    kvId: "0123456789abcdef0123456789abcdef",
    bucket: "altpress-small-print",
  };

  it("holds the IDs and leaves secrets as secret bindings", () => {
    const text = renderConfig(site);
    expect(text).toContain(site.databaseId);
    expect(text).toContain(site.kvId);
    expect(text).toContain("MASTER_KEY: bindings.secret()");
    expect(text).toContain('ResendGate: exports.durableObject({ storage: "sqlite" })');
  });

  it("refuses a value that could change the file", () => {
    expect(() => renderConfig({ ...site, siteUrl: 'https://x.test"), evil("' })).toThrow(
      /site address/,
    );
    expect(() => renderConfig({ ...site, name: "a b" })).toThrow(/site name/);
  });
});

describe("slugify", () => {
  it("makes a safe name", () => {
    expect(slugify("Small Print")).toBe("altpress-small-print");
    expect(slugify("  Café & Co.  ")).toBe("altpress-cafe-co");
    expect(slugify("!!!")).toBe("altpress-site");
    expect(slugify("x".repeat(100))).toBe(`altpress-${"x".repeat(40)}`);
  });
});

describe("reading cf answers", () => {
  it("finds a database ID in JSON and in plain text", () => {
    const id = "11111111-2222-3333-4444-555555555555";
    expect(parseDatabaseId(JSON.stringify({ result: { uuid: id } }))).toBe(id);
    expect(parseDatabaseId(`Created database ${id}`)).toBe(id);
    expect(parseDatabaseId("nothing here")).toBeUndefined();
  });

  it("finds a KV ID", () => {
    const id = "0123456789abcdef0123456789abcdef";
    expect(parseKvId(JSON.stringify({ result: { id } }))).toBe(id);
    expect(parseKvId("no id")).toBeUndefined();
  });

  it("finds the workers.dev address", () => {
    expect(parseWorkersDevUrl("Live at https://a-b.c-d.workers.dev ok")).toBe(
      "https://a-b.c-d.workers.dev",
    );
    expect(parseWorkersDevUrl("nothing")).toBeUndefined();
  });
});

describe("planOwner", () => {
  const input = {
    email: " Owner@Example.test ",
    name: "Ow Ner",
    siteUrl: "https://example.test/",
    now: 1_800_000_000_000,
  };

  it("puts text in params and numbers in the SQL", async () => {
    const plan = await planOwner(input);
    expect(plan.statements[0]?.params).toEqual([
      expect.stringMatching(/^usr_[0-9A-Za-z]{24}$/),
      "Ow Ner",
      "owner@example.test",
    ]);
    expect(plan.statements[0]?.sql).not.toContain("owner@example.test");
    expect(plan.statements[1]?.sql).toContain(String(input.now + 15 * 60 * 1000));
  });

  it("builds a link on the site address", async () => {
    const { signInLink } = await planOwner(input);
    expect(signInLink).toMatch(
      /^https:\/\/example\.test\/auth\/magic-link\/verify\?token=[A-Za-z]{32}&callbackURL=%2Fadmin%2F$/,
    );
  });

  it("makes a new token every time", async () => {
    expect((await planOwner(input)).signInLink).not.toBe((await planOwner(input)).signInLink);
  });
});

function fakeFetch(status: number, body: unknown): Fetch {
  return async () => ({
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
    arrayBuffer: async () => new TextEncoder().encode("archive").buffer as ArrayBuffer,
  });
}

describe("latestVersion", () => {
  it("reads the newest release", async () => {
    expect(await latestVersion(fakeFetch(200, { tag_name: "v1.2.3" }))).toBe("1.2.3");
  });

  it("refuses a name that is not a version", async () => {
    await expect(latestVersion(fakeFetch(200, { tag_name: "main; rm" }))).rejects.toThrow(
      /version name/,
    );
    await expect(latestVersion(fakeFetch(404, {}))).rejects.toThrow(/Could not find/);
  });
});

describe("downloadRelease", () => {
  it("downloads one tag and unpacks it", async () => {
    const dir = await mkdtemp(join(tmpdir(), "altpress-dl-"));
    try {
      const calls: string[][] = [];
      const folders: (string | undefined)[] = [];
      const runner: Runner = {
        async run(args, options) {
          calls.push(args);
          folders.push(options?.cwd);
          return { code: 0, stdout: "", stderr: "" };
        },
      };
      let url = "";
      const fetchFn: Fetch = async (address) => {
        url = address;
        return fakeFetch(200, {})(address);
      };
      await downloadRelease("v1.2.3", dir, fetchFn, runner);
      expect(url).toBe(
        "https://github.com/Synthetic-Brain-Company/altpress/archive/refs/tags/v1.2.3.tar.gz",
      );
      expect(calls[0]?.slice(0, 2)).toEqual(["tar", "-xzf"]);
      expect(calls[0]).toContain("--strip-components=1");
      // Short paths only: a Windows path such as C:\\x breaks GNU tar.
      expect(folders[0]).toBe(dir);
      expect(calls[0]).toEqual([
        "tar",
        "-xzf",
        ".altpress-download.tar.gz",
        "--strip-components=1",
      ]);
      expect(await readFile(join(dir, ".altpress-download.tar.gz"), "utf8")).toBe("archive");
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("shows tar's own message when unpacking fails", async () => {
    const dir = await mkdtemp(join(tmpdir(), "altpress-dl-"));
    try {
      const runner: Runner = {
        run: async () => ({ code: 2, stdout: "", stderr: "tar: Cannot open: No such file\nmore" }),
      };
      await expect(downloadRelease("1.0.0", dir, fakeFetch(200, {}), runner)).rejects.toThrow(
        /\(tar: Cannot open: No such file\)/,
      );
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("refuses a version that is not a number and a download that fails", async () => {
    const runner: Runner = { run: async () => ({ code: 0, stdout: "", stderr: "" }) };
    await expect(downloadRelease("../x", "/nowhere", fakeFetch(200, {}), runner)).rejects.toThrow(
      /not a version/,
    );
    await expect(downloadRelease("1.0.0", "/nowhere", fakeFetch(404, {}), runner)).rejects.toThrow(
      /error 404/,
    );
  });
});
