import { env } from "cloudflare:test";
import { createAuth } from "@altpress/auth";
import {
  type Actor,
  CEILING_MAX_BYTES,
  createAgentKey,
  DEFAULT_MAX_BYTES,
  maxUploadBytes,
  setSetting,
  uploadMedia,
} from "@altpress/core";
import { activityEntries, createDb, media, user } from "@altpress/db";
import { createTestOutbox } from "@altpress/email";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../src/app";
import { resetDatabase } from "./migrate";

const BASE_URL = "http://localhost:8787";
const AUTH_SECRET = "made-up-test-secret-that-is-long-enough-123456";
const MASTER_KEY = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))));
const testEnv = { ...env, SITE_URL: BASE_URL, BETTER_AUTH_SECRET: AUTH_SECRET, MASTER_KEY };
const db = () => createDb(env.DB);
const owner: Actor = { type: "user", id: "usr_00000000000000000000000a", role: "owner" };

beforeEach(resetDatabase);

async function signIn(email: string, role: "owner" | "editor" | "author" | "reader") {
  await db().insert(user).values({ name: "Example Person", email, emailVerified: true, role });
  const outbox = createTestOutbox({ ENV: "test" });
  const auth = createAuth({ db: db(), email: outbox, secret: AUTH_SECRET, baseURL: BASE_URL });
  const headers = new Headers({ origin: BASE_URL, host: "localhost:8787" });
  await auth.api.signInMagicLink({ body: { email }, headers });
  const url = outbox.messages.at(-1)?.text.match(/https?:\/\/\S+/)?.[0] ?? "";
  const token = new URL(url || BASE_URL).searchParams.get("token") ?? "";
  const response = await auth.api.magicLinkVerify({ query: { token }, headers, asResponse: true });
  const cookie = response.headers
    .getSetCookie()
    .map((line) => line.split(";")[0])
    .filter((pair) => pair?.includes("session_token"))
    .join("; ");
  expect(cookie).not.toBe("");
  return cookie;
}

const bytes = (...parts: (number[] | string)[]) =>
  new Uint8Array(
    parts.flatMap((part) =>
      typeof part === "string" ? [...part].map((c) => c.charCodeAt(0)) : part,
    ),
  );
const be32 = (n: number) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
/** A tiny but real PNG header with a size. `pad` adds bytes after it. */
const png = (w = 40, h = 30, pad = 0) =>
  bytes(
    [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a],
    be32(13),
    "IHDR",
    be32(w),
    be32(h),
    [8, 6, 0, 0, 0],
    new Array(pad).fill(7),
  );

/** Sends a file as a form, with the Content-Length a browser would add. */
async function upload(
  file: Uint8Array | null,
  options: { cookie?: string; bearer?: string; name?: string; type?: string; field?: string } = {},
) {
  const form = new FormData();
  if (file) {
    form.append(
      options.field ?? "file",
      new File([file], options.name ?? "door.png", { type: options.type ?? "image/png" }),
    );
  }
  const packed = new Response(form);
  const body = await packed.arrayBuffer();
  const headers: Record<string, string> = {
    "content-type": packed.headers.get("content-type") ?? "",
    "content-length": String(body.byteLength),
  };
  if (options.cookie) headers.cookie = options.cookie;
  if (options.bearer) headers.authorization = `Bearer ${options.bearer}`;
  return createApp().request(
    `${BASE_URL}/api/v1/media`,
    { method: "POST", headers, body },
    testEnv,
  );
}

const get = (path: string, headers: Record<string, string> = {}) =>
  createApp().request(`${BASE_URL}${path}`, { headers }, testEnv);

describe("uploading a picture", () => {
  it("saves the file, the record and the activity entry", async () => {
    const cookie = await signIn("owner@example.com", "owner");
    const res = await upload(png(640, 480, 100), { cookie, name: "../../my door.png" });
    expect(res.status).toBe(201);
    const body = (await res.json()) as Record<string, unknown>;
    expect(body).toMatchObject({
      contentType: "image/png",
      width: 640,
      height: 480,
      size: png(640, 480, 100).byteLength,
      filename: "my door.png",
    });
    expect(String(body.id)).toMatch(/^med_[0-9A-Za-z]{24}$/);
    expect(body.url).toBe(`/media/${body.id}`);

    const stored = await env.BUCKET.get(`media/${body.id}`);
    expect(stored?.httpMetadata?.contentType).toBe("image/png");
    expect(stored?.size).toBe(png(640, 480, 100).byteLength);
    const [row] = await db().select().from(media);
    expect(row).toMatchObject({ id: body.id, createdByType: "user", width: 640 });
    const [entry] = await db().select().from(activityEntries);
    expect(entry).toMatchObject({
      action: "media.uploaded",
      targetType: "media",
      targetId: body.id,
    });
    // The file's name is not in the log.
    expect(JSON.stringify(entry)).not.toContain("door");
  });

  it("takes the type from the bytes, not from the name or the header", async () => {
    const cookie = await signIn("owner@example.com", "owner");
    const svg = bytes("<svg xmlns='http://www.w3.org/2000/svg' onload='alert(1)'></svg>");
    const html = bytes("<html><script>alert(1)</script></html>");
    for (const file of [svg, html]) {
      const res = await upload(file, { cookie, name: "x.png", type: "image/png" });
      expect(res.status).toBe(400);
      expect(await res.json()).toMatchObject({ error: { code: "invalid_input", field: "file" } });
    }
    // A real PNG is accepted even if it is sent with a wrong name and type.
    const real = await upload(png(), { cookie, name: "notes.txt", type: "text/plain" });
    expect(real.status).toBe(201);
    expect(((await real.json()) as { contentType: string }).contentType).toBe("image/png");
    expect(await db().select().from(media)).toHaveLength(1);
  });

  it("refuses an empty file, a missing file and the wrong kind of body", async () => {
    const cookie = await signIn("owner@example.com", "owner");
    expect((await upload(new Uint8Array(0), { cookie })).status).toBe(400);
    expect((await upload(null, { cookie })).status).toBe(400);
    expect((await upload(png(), { cookie, field: "picture" })).status).toBe(400);
    const json = await createApp().request(
      `${BASE_URL}/api/v1/media`,
      { method: "POST", headers: { cookie, "content-type": "application/json" }, body: "{}" },
      testEnv,
    );
    expect(json.status).toBe(400);
    expect(await db().select().from(media)).toHaveLength(0);
  });

  it("refuses a picture over the limit, before it reads the file", async () => {
    const cookie = await signIn("owner@example.com", "owner");
    await setSetting(db(), owner, "media.maxbytes", 2048);
    expect((await upload(png(10, 10, 3000), { cookie })).status).toBe(400);
    expect((await upload(png(10, 10, 100), { cookie })).status).toBe(201);
    // A real, small picture with a declared size over the limit is refused on the declared size.
    const form = new FormData();
    form.append("file", new File([png(10, 10, 100)], "door.png", { type: "image/png" }));
    const packed = new Response(form);
    const type = packed.headers.get("content-type") ?? "";
    const real = await packed.arrayBuffer();
    const send = (headers: Record<string, string>, body: BodyInit) =>
      createApp().request(
        `${BASE_URL}/api/v1/media`,
        { method: "POST", headers: { cookie, "content-type": type, ...headers }, body },
        testEnv,
      );
    const lying = await send({ "content-length": "999999" }, real);
    expect(lying.status).toBe(400);
    expect(await lying.json()).toMatchObject({ error: { field: "file" } });
    // The same picture with the true size is fine.
    expect((await send({ "content-length": String(real.byteLength) }, real)).status).toBe(201);
    // No declared size at all is refused too, even when the body is a good picture.
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new Uint8Array(real));
        controller.close();
      },
    });
    const none = await send({}, stream);
    expect(none.status).toBe(400);
  });

  it("is open to staff and to a key with media:write, and to nobody else", async () => {
    const ownerCookie = await signIn("owner@example.com", "owner");
    const editor = await signIn("editor@example.com", "editor");
    const author = await signIn("author@example.com", "author");
    const reader = await signIn("reader@example.com", "reader");
    expect((await upload(png(), { cookie: ownerCookie })).status).toBe(201);
    expect((await upload(png(), { cookie: editor })).status).toBe(201);
    expect((await upload(png(), { cookie: author })).status).toBe(201);
    expect((await upload(png(), { cookie: reader })).status).toBe(403);
    expect((await upload(png())).status).toBe(401);

    const withScope = await createAgentKey(db(), owner, { name: "a", scopes: ["media:write"] });
    const without = await createAgentKey(db(), owner, {
      name: "b",
      scopes: ["drafts:write", "posts:read"],
    });
    const sent = await upload(png(), { bearer: withScope.secret });
    expect(sent.status).toBe(201);
    expect((await upload(png(), { bearer: without.secret })).status).toBe(403);
    expect((await upload(png(), { bearer: "ap_notarealkey" })).status).toBe(401);
    const [entry] = (await db().select().from(activityEntries)).filter(
      (e) => e.actorType === "agent_key",
    );
    expect(entry).toMatchObject({ action: "media.uploaded", actorType: "agent_key" });
    const rows = await db().select().from(media);
    expect(rows.filter((r) => r.createdByType === "agent_key")).toHaveLength(1);
    expect(rows).toHaveLength(4);
  });
});

describe("showing a picture", () => {
  async function saved() {
    const cookie = await signIn("owner@example.com", "owner");
    const res = await upload(png(64, 48), { cookie });
    return ((await res.json()) as { id: string }).id;
  }

  it("serves the file to anyone, with long cache and safe headers", async () => {
    const id = await saved();
    const res = await get(`/media/${id}`);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("image/png");
    expect(res.headers.get("cache-control")).toBe("public, max-age=31536000, immutable");
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");
    expect(res.headers.get("content-security-policy")).toBe("default-src 'none'; sandbox");
    expect(new Uint8Array(await res.arrayBuffer())).toEqual(png(64, 48));
  });

  it("answers 304 when the browser already has it", async () => {
    const id = await saved();
    const first = await get(`/media/${id}`);
    const etag = first.headers.get("etag") ?? "";
    expect(etag).not.toBe("");
    const again = await get(`/media/${id}`, { "if-none-match": etag });
    expect(again.status).toBe(304);
    expect(await again.text()).toBe("");
  });

  it("answers 404 for an unknown picture and for an address that is not an ID", async () => {
    expect((await get("/media/med_000000000000000000000000")).status).toBe(404);
    for (const bad of [
      "x",
      "med_short",
      "med_000000000000000000000000x",
      "..%2F..%2Fsecret",
      "med_00000000000000000000000%2F",
    ]) {
      expect((await get(`/media/${bad}`)).status, bad).toBe(404);
    }
  });

  it("never sends a stored file that is not a picture type as one", async () => {
    await env.BUCKET.put("media/med_aaaaaaaaaaaaaaaaaaaaaaaa", "<script>alert(1)</script>", {
      httpMetadata: { contentType: "text/html" },
    });
    const res = await get("/media/med_aaaaaaaaaaaaaaaaaaaaaaaa");
    expect(res.headers.get("content-type")).toBe("application/octet-stream");
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");
    expect(res.headers.get("content-security-policy")).toContain("sandbox");
  });

  it("does not serve other things in the bucket", async () => {
    await env.BUCKET.put("secret.txt", "private");
    expect((await get("/media/secret.txt")).status).toBe(404);
    // A file under the media/ folder that is not named like a picture ID is not served either.
    await env.BUCKET.put("media/notes", "private", { httpMetadata: { contentType: "image/png" } });
    expect((await get("/media/notes")).status).toBe(404);
  });
});

describe("the upload limit", () => {
  it("is 10 MB unless the owner sets another number, and never more than 50 MB", async () => {
    expect(await maxUploadBytes(db())).toBe(DEFAULT_MAX_BYTES);
    await setSetting(db(), owner, "media.maxbytes", 5_000_000);
    expect(await maxUploadBytes(db())).toBe(5_000_000);
    await setSetting(db(), owner, "media.maxbytes", 10 ** 12);
    expect(await maxUploadBytes(db())).toBe(CEILING_MAX_BYTES);
    for (const nonsense of ["big", -5, 0, 100, 1.5, null]) {
      await setSetting(db(), owner, "media.maxbytes", nonsense);
      expect(await maxUploadBytes(db()), String(nonsense)).toBe(DEFAULT_MAX_BYTES);
    }
  });
});

describe("a failed save", () => {
  it("removes the file again when the record cannot be saved", async () => {
    const calls: string[] = [];
    const store = {
      async put(key: string) {
        calls.push(`put ${key}`);
      },
      async delete(key: string) {
        calls.push(`delete ${key}`);
      },
    };
    const broken = db();
    vi.spyOn(broken, "batch").mockRejectedValue(new Error("database down"));
    await expect(
      uploadMedia(broken, store, owner, { bytes: png(), filename: "a.png" }),
    ).rejects.toThrow("database down");
    expect(calls).toHaveLength(2);
    expect(calls[0]?.replace("put ", "")).toBe(calls[1]?.replace("delete ", ""));
    expect(await db().select().from(media)).toHaveLength(0);
  });
});
