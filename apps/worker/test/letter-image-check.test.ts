import { env } from "cloudflare:test";
import type { ModelInput, ModelProvider } from "@altpress/agents";
import { createAuth } from "@altpress/auth";
import { checkImages, createAgentKey, MAX_CHECKED_IMAGES } from "@altpress/core";
import { activityEntries, createDb, eq, media, posts, user } from "@altpress/db";
import { createTestOutbox } from "@altpress/email";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { resetDatabase } from "./migrate";

const BASE_URL = "http://localhost:8787";
const AUTH_SECRET = "made-up-test-secret-that-is-long-enough-123456";
const MASTER_KEY = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))));
const testEnv = { ...env, SITE_URL: BASE_URL, BETTER_AUTH_SECRET: AUTH_SECRET, MASTER_KEY };
const db = () => createDb(env.DB);
const MODEL = "@cf/openai/gpt-oss-20b";

async function signIn(email: string, role: "owner" | "editor" | "author") {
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

let modelText: string;
let modelCalls: ModelInput[];
let modelFails: boolean;

function app() {
  return createApp({
    newsletter: {
      model: (): ModelProvider => ({
        model: MODEL,
        async generate(input) {
          modelCalls.push(input);
          if (modelFails) throw new Error("the model is down");
          return { text: modelText, tokensIn: 1000, tokensOut: 500 };
        },
      }),
    },
  });
}

function call(
  method: "GET" | "POST" | "PATCH" | "DELETE",
  path: string,
  init: { cookie?: string; bearer?: string; body?: unknown; headers?: Record<string, string> } = {},
) {
  const headers: Record<string, string> = { ...init.headers };
  if (init.cookie) headers.cookie = init.cookie;
  if (init.bearer) headers.authorization = `Bearer ${init.bearer}`;
  if (init.body !== undefined) headers["content-type"] = "application/json";
  return app().request(
    `${BASE_URL}/api/v1${path}`,
    {
      method,
      headers,
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
    },
    testEnv,
  );
}
const letters = (method: "GET" | "POST" | "DELETE", init = {}, path = "") =>
  call(method, `/newsletter-drafts${path}`, init);

const goodAnswer = JSON.stringify({
  title: "This week: fees and bridges",
  subtitle: "Two stories worth your time",
  intro: "Hello.\n\nHere is what we wrote.",
  items: [
    { n: 1, blurb: "The fee is small and fixed." },
    { n: 2, blurb: "The bridge is open again." },
  ],
  outro: "See you next week.",
  subjects: ["One", "Two", "Three", "Four", "Five"],
  previews: ["Preview one", "Preview two", "Preview three"],
});

let ownerCookie: string;
let editorCookie: string;
beforeEach(async () => {
  await resetDatabase();
  modelCalls = [];
  modelText = goodAnswer;
  modelFails = false;
  ownerCookie = await signIn("owner@example.com", "owner");
  editorCookie = await signIn("editor@example.com", "editor");
});

function doc(text: string) {
  return { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text }] }] };
}

async function makePost(title: string, text: string) {
  const res = await call("POST", "/posts", {
    cookie: ownerCookie,
    body: { title, content: doc(text) },
  });
  expect(res.status).toBe(201);
  return ((await res.json()) as { id: string }).id;
}

const OWNER = { type: "user", id: "usr_00000000000000000000000a", role: "owner" } as const;

/** Writes one letter. Its draft post links to the source post, at `/<slug>`. */
async function makeLetter() {
  const source = await makePost("The UPI fee", "The fee is small.");
  const res = await letters("POST", { cookie: ownerCookie, body: { postIds: [source] } });
  expect(res.status).toBe(201);
  const { draft } = (await res.json()) as { draft: { id: string; postId: string } };
  const [src] = await db().select({ slug: posts.slug }).from(posts).where(eq(posts.id, source));
  return { id: draft.id, postId: draft.postId, source, slug: src?.slug ?? "" };
}

/** A picture ID that fits the rule `med_` and 24 letters or digits. */
const pictureId = (n: number) => `med_${"p".repeat(21)}${String(n).padStart(3, "0")}`;

async function addPicture(
  n: number,
  size: { bytes?: number; width?: number; height?: number } = {},
) {
  await db()
    .insert(media)
    .values({
      id: pictureId(n),
      filename: "made-up.png",
      contentType: "image/png",
      byteSize: size.bytes ?? 80_000,
      width: size.width ?? 800,
      height: size.height ?? 400,
      createdByType: "user",
      createdById: "usr_00000000000000000000000a",
    });
}

/** Gives the letter's post exactly these pictures. `src` may be any address. */
async function setPictures(postId: string, pictures: { src: string; alt?: string }[]) {
  const content = {
    type: "doc",
    content: pictures.map((picture) => ({
      type: "image",
      attrs: { src: picture.src, alt: picture.alt ?? "A made-up picture" },
    })),
  };
  await db()
    .update(posts)
    .set({ content: JSON.stringify(content) })
    .where(eq(posts.id, postId));
}
const at = (n: number) => `/media/${pictureId(n)}`;

interface Found {
  checkedAt: string;
  total: number;
  truncated: boolean;
  totalBytes: number;
  images: {
    src: string;
    status: string;
    bytes: number | null;
    width: number | null;
    height: number | null;
    notes: string[];
  }[];
}

const check = (id: string, init: { cookie?: string; bearer?: string } = {}) =>
  letters("POST", { ...init, body: {} }, `/${id}/image-check`);

async function run(id: string) {
  const res = await check(id, { cookie: ownerCookie });
  expect(res.status).toBe(200);
  return (await res.json()) as Found;
}

describe("POST /api/v1/newsletter-drafts/{id}/image-check", () => {
  it("says a normal picture is fine and gives its saved size", async () => {
    const letter = await makeLetter();
    await addPicture(1, { bytes: 80_000, width: 800, height: 400 });
    await setPictures(letter.postId, [{ src: at(1) }]);
    const found = await run(letter.id);
    expect(found.images).toEqual([
      { src: at(1), status: "ok", bytes: 80_000, width: 800, height: 400, notes: [] },
    ]);
    expect(found).toMatchObject({ total: 1, truncated: false, totalBytes: 80_000 });
    expect(typeof found.checkedAt).toBe("string");
  });

  it("warns about a big file, and only above 500 KB", async () => {
    const letter = await makeLetter();
    await addPicture(1, { bytes: 600_000 });
    await addPicture(2, { bytes: 500_000 });
    await setPictures(letter.postId, [{ src: at(1) }, { src: at(2) }]);
    const found = await run(letter.id);
    expect(found.images[0]).toMatchObject({ status: "warning" });
    expect(found.images[0]?.notes).toEqual([
      "The file is 600 KB. A big picture makes the email slow to open. Try a smaller one.",
    ]);
    expect(found.images[1]).toMatchObject({ status: "ok", notes: [] });
  });

  it("uses MB above one million bytes and KB below", async () => {
    const letter = await makeLetter();
    await addPicture(1, { bytes: 1_250_000 });
    await setPictures(letter.postId, [{ src: at(1) }]);
    expect((await run(letter.id)).images[0]?.notes[0]).toContain("The file is 1.3 MB.");
  });

  it("warns about a picture wider than 1200 pixels, and only above", async () => {
    const letter = await makeLetter();
    await addPicture(1, { width: 3000, height: 2000 });
    await addPicture(2, { width: 1200, height: 800 });
    await setPictures(letter.postId, [{ src: at(1) }, { src: at(2) }]);
    const found = await run(letter.id);
    expect(found.images[0]).toMatchObject({ status: "warning" });
    expect(found.images[0]?.notes).toEqual([
      "It is 3000 pixels wide. An email shows it at 600 pixels, or 1200 on a sharp screen.",
    ]);
    expect(found.images[1]?.status).toBe("ok");
  });

  it("looks at the width and not the height", async () => {
    const letter = await makeLetter();
    await addPicture(1, { width: 800, height: 3000 });
    await addPicture(2, { width: 3000, height: 500 });
    await setPictures(letter.postId, [{ src: at(1) }, { src: at(2) }]);
    const found = await run(letter.id);
    expect(found.images.map((i) => i.status)).toEqual(["ok", "warning"]);
  });

  it("warns about a picture with no alt text", async () => {
    const letter = await makeLetter();
    await addPicture(1);
    await setPictures(letter.postId, [
      { src: at(1), alt: "" },
      { src: at(1), alt: "   " },
    ]);
    const found = await run(letter.id);
    for (const image of found.images) {
      expect(image.status).toBe("warning");
      expect(image.notes).toEqual([
        "It has no alt text. A reader who cannot see the picture gets nothing.",
      ]);
    }
  });

  it("gives all the notes for one picture", async () => {
    const letter = await makeLetter();
    await addPicture(1, { bytes: 2_000_000, width: 4000, height: 3000 });
    await setPictures(letter.postId, [{ src: at(1), alt: "" }]);
    const found = await run(letter.id);
    expect(found.images[0]?.status).toBe("warning");
    expect(found.images[0]?.notes).toHaveLength(3);
  });

  it("says a picture whose file is gone is missing", async () => {
    const letter = await makeLetter();
    await setPictures(letter.postId, [{ src: at(9) }]);
    const found = await run(letter.id);
    expect(found.images[0]).toEqual({
      src: at(9),
      status: "broken",
      bytes: null,
      width: null,
      height: null,
      notes: ["The file is not on your site any more. The letter would show an empty box."],
    });
    expect(found.totalBytes).toBe(0);
  });

  it("lists a picture each time it is used, and adds up the weight", async () => {
    const letter = await makeLetter();
    await addPicture(1, { bytes: 100_000 });
    await addPicture(2, { bytes: 200_000 });
    await setPictures(letter.postId, [
      { src: at(1) },
      { src: at(2) },
      { src: at(1) },
      { src: at(7) },
    ]);
    const found = await run(letter.id);
    expect(found.images.map((i) => i.src)).toEqual([at(1), at(2), at(1), at(7)]);
    expect(found.total).toBe(4);
    expect(found.totalBytes).toBe(400_000);
  });

  it("does not list a picture from another site, the same as the email", async () => {
    const letter = await makeLetter();
    await addPicture(1);
    await setPictures(letter.postId, [
      { src: "https://tracker.example.com/pixel.png" },
      { src: "/media/not-an-id" },
      { src: at(1) },
    ]);
    const found = await run(letter.id);
    expect(found.images.map((i) => i.src)).toEqual([at(1)]);
    expect(found.total).toBe(1);
  });

  it("gives an empty answer for a letter with no pictures", async () => {
    const letter = await makeLetter();
    const found = await run(letter.id);
    expect(found).toMatchObject({ total: 0, truncated: false, totalBytes: 0, images: [] });
  });

  it("checks at most 30 pictures and says how many there are", async () => {
    const letter = await makeLetter();
    const many = Array.from({ length: MAX_CHECKED_IMAGES + 5 }, (_, n) => n + 1);
    for (const n of many) await addPicture(n, { bytes: 1000 });
    await setPictures(
      letter.postId,
      many.map((n) => ({ src: at(n) })),
    );
    const found = await run(letter.id);
    expect(found.images).toHaveLength(MAX_CHECKED_IMAGES);
    expect(found.total).toBe(MAX_CHECKED_IMAGES + 5);
    expect(found.truncated).toBe(true);
    expect(found.totalBytes).toBe(MAX_CHECKED_IMAGES * 1000);
  });

  it("writes the counts to the activity log and no picture address", async () => {
    const letter = await makeLetter();
    await addPicture(1, { bytes: 900_000 });
    await addPicture(2);
    await setPictures(letter.postId, [{ src: at(1) }, { src: at(2) }, { src: at(5) }]);
    await run(letter.id);
    const rows = (await db().select().from(activityEntries)).filter(
      (row) => row.action === "newsletter.images_checked",
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ targetType: "post", targetId: letter.postId });
    expect(JSON.parse(rows[0]?.details ?? "{}")).toEqual({ checked: 3, broken: 1, warning: 1 });
    expect(rows[0]?.details).not.toContain("med_");
  });

  it("changes nothing in the post", async () => {
    const letter = await makeLetter();
    await addPicture(1, { bytes: 900_000 });
    await setPictures(letter.postId, [{ src: at(1) }]);
    const before = await db().select().from(posts).where(eq(posts.id, letter.postId));
    await run(letter.id);
    const after = await db().select().from(posts).where(eq(posts.id, letter.postId));
    expect(after).toEqual(before);
  });

  it("lets an editor do it, and turns a key and a visitor away", async () => {
    const letter = await makeLetter();
    const key = await createAgentKey(db(), OWNER, {
      name: "A key",
      scopes: ["posts:read", "drafts:write"],
    });
    expect((await check(letter.id, { cookie: editorCookie })).status).toBe(200);
    expect((await check(letter.id, { bearer: key.secret })).status).toBe(401);
    expect((await check(letter.id)).status).toBe(401);
  });

  it("answers 404 for a letter that does not exist or is deleted", async () => {
    const letter = await makeLetter();
    expect((await check("ndr_doesnotexist0000000000000", { cookie: ownerCookie })).status).toBe(
      404,
    );
    await letters("DELETE", { cookie: ownerCookie }, `/${letter.id}`);
    expect((await check(letter.id, { cookie: ownerCookie })).status).toBe(404);
  });

  it("refuses an author when the function is called directly", async () => {
    const letter = await makeLetter();
    await expect(
      checkImages(
        db(),
        { type: "user", id: "usr_00000000000000000000000b", role: "author" },
        letter.postId,
        [],
      ),
    ).rejects.toThrow();
  });

  it("refuses an agent key or the system when the function is called directly", async () => {
    const letter = await makeLetter();
    await expect(checkImages(db(), { type: "system" }, letter.postId, [])).rejects.toMatchObject({
      code: "not_allowed",
    });
    await expect(
      checkImages(
        db(),
        { type: "agent_key", id: "key_00000000000000000000000a", scopes: ["posts:read"] },
        letter.postId,
        [],
      ),
    ).rejects.toThrow();
  });
});
