import { env } from "cloudflare:test";
import {
  listSubscribers,
  loadReadingInsights,
  READING_INSIGHTS_LEVEL,
  READING_INSIGHTS_WORDING,
  READING_INSIGHTS_WORDINGS,
} from "@altpress/core";
import { activityEntries, consents, createDb, eq, settings, subscribers } from "@altpress/db";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { outboxFor } from "../src/email";
import { resetDatabase } from "./migrate";

const testEnv = {
  ...env,
  ENV: "test",
  SITE_URL: "https://news.example.test",
} as unknown as Env;
const app = createApp();
const db = () => createDb(env.DB);
const owner = { type: "user", id: "usr_00000000000000000000000a", role: "owner" } as const;
const EMAIL = "reader@example.test";

const subscribe = (extra: Record<string, string> = {}) =>
  app.request(
    "/subscribe",
    {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ email: EMAIL, ...extra }),
    },
    testEnv,
  );

function lastToken(): string {
  const mail = outboxFor(testEnv).messages.at(-1);
  const token = mail?.text.match(/\/confirm\/([A-Za-z0-9_-]{32})/)?.[1];
  if (!token) throw new Error("no confirm link in the last email");
  return token;
}

const confirmWith = (token: string, fields?: Record<string, string>) =>
  app.request(
    `/confirm/${token}`,
    fields
      ? {
          method: "POST",
          headers: { "content-type": "application/x-www-form-urlencoded" },
          body: new URLSearchParams(fields),
        }
      : { method: "POST" },
    testEnv,
  );

async function pending() {
  await subscribe();
  return lastToken();
}

const allConsents = () => db().select().from(consents);

beforeEach(async () => {
  await resetDatabase();
  outboxFor(testEnv).clear();
});

describe("the question on the confirm page", () => {
  it("shows an unticked box with the exact words, and the site name in them", async () => {
    const token = await pending();
    const res = await app.request(`/confirm/${token}`, {}, testEnv);
    const html = await res.text();
    expect(html).toMatch(/<input type="checkbox" name="readingInsights" value="yes">/);
    expect(html).not.toMatch(/checked/i);
    expect(html).toContain("which emails I open and what I read");
    expect(html).toContain("I still get every email");
    expect(html).toContain("I can change my mind at any time");
    // The box is a separate question: the confirm button is its own button.
    expect(html).toContain("Confirm my subscription");
  });

  it("shows the site name as plain text, never as HTML", async () => {
    await db()
      .insert(settings)
      .values({ key: "site.name", value: JSON.stringify('<img src=x onerror=alert(1)> & "Co"') });
    const token = await pending();
    const html = await (await app.request(`/confirm/${token}`, {}, testEnv)).text();
    expect(html).not.toContain("<img");
    expect(html).toContain("&#60;img src=x onerror=alert(1)&#62; &#38; &#34;Co&#34;");
  });

  it("keeps every version of the words as it was, so a changed sentence must be a new version", () => {
    expect(READING_INSIGHTS_WORDINGS["reading-insights-1"]("The Site")).toBe(
      "Let The Site see which emails I open and what I read, so it can send me better writing. If I do not tick this box, I still get every email.",
    );
    expect(READING_INSIGHTS_WORDINGS["reading-insights-2"]("The Site")).toBe(
      "Let The Site see which emails I open and what I read, so it can send me better writing. If I do not tick this box, I still get every email. I can change my mind at any time.",
    );
    // The words a reader sees now are the newest version.
    expect(READING_INSIGHTS_WORDING.version).toBe("reading-insights-2");
    expect(READING_INSIGHTS_WORDING.text("The Site")).toBe(
      READING_INSIGHTS_WORDINGS["reading-insights-2"]("The Site"),
    );
  });
});

describe("saving the answer", () => {
  it("saves a yes with the level, the wording version and where it was given, and confirms", async () => {
    const token = await pending();
    const res = await confirmWith(token, { readingInsights: "yes" });
    expect(res.status).toBe(200);
    const [row] = await db().select().from(subscribers).where(eq(subscribers.email, EMAIL));
    expect(row?.status).toBe("confirmed");
    const rows = await allConsents();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      subscriberId: row?.id,
      level: READING_INSIGHTS_LEVEL,
      given: true,
      wording: "reading-insights-2",
      source: "confirm_page",
    });
    expect(rows[0]?.id).toMatch(/^cns_[0-9A-Za-z]{24}$/);
    expect(rows[0]?.createdAt).toBeInstanceOf(Date);
  });

  it("logs it without the address", async () => {
    const token = await pending();
    await confirmWith(token, { readingInsights: "yes" });
    const log = await db()
      .select()
      .from(activityEntries)
      .where(eq(activityEntries.action, "subscriber.consent_given"));
    expect(log).toHaveLength(1);
    expect(log[0]?.actorType).toBe("system");
    expect(JSON.stringify(log[0])).not.toContain("@");
    expect(JSON.parse(String(log[0]?.details))).toEqual({
      level: 2,
      wording: "reading-insights-2",
    });
  });

  it("saves nothing when the box is not ticked, and the reader is still confirmed", async () => {
    const token = await pending();
    const res = await confirmWith(token, {});
    expect(res.status).toBe(200);
    expect(await allConsents()).toEqual([]);
    const [row] = await db().select().from(subscribers).where(eq(subscribers.email, EMAIL));
    expect(row?.status).toBe("confirmed");
  });

  it("saves nothing for a call with no form, like a script", async () => {
    const token = await pending();
    expect((await confirmWith(token)).status).toBe(200);
    expect(await allConsents()).toEqual([]);
  });

  it("counts only the value the box sends, nothing else", async () => {
    for (const value of ["on", "true", "1", "YES", "", "no"]) {
      await resetDatabase();
      outboxFor(testEnv).clear();
      const token = await pending();
      await confirmWith(token, { readingInsights: value });
      expect(await allConsents(), value).toEqual([]);
    }
  });

  it("ignores the answer on the first sign-up form, so nobody can say yes for another address", async () => {
    await subscribe({ readingInsights: "yes" });
    await confirmWith(lastToken(), {});
    expect(await allConsents()).toEqual([]);
  });

  it("saves nothing for a link that is unknown, expired or already used", async () => {
    expect((await confirmWith("a".repeat(32), { readingInsights: "yes" })).status).toBe(404);
    const token = await pending();
    await db()
      .update(subscribers)
      .set({ tokenExpiresAt: new Date(Date.now() - 1000) })
      .where(eq(subscribers.email, EMAIL));
    expect((await confirmWith(token, { readingInsights: "yes" })).status).toBe(410);
    expect(await allConsents()).toEqual([]);
    await resetDatabase();
    outboxFor(testEnv).clear();
    const used = await pending();
    await confirmWith(used, { readingInsights: "yes" });
    expect((await confirmWith(used, { readingInsights: "yes" })).status).toBe(404);
    expect(await allConsents()).toHaveLength(1);
  });

  it("does not let a reader who left be given a yes", async () => {
    const token = await pending();
    await db()
      .update(subscribers)
      .set({ status: "unsubscribed" })
      .where(eq(subscribers.email, EMAIL));
    expect((await confirmWith(token, { readingInsights: "yes" })).status).toBe(404);
    expect(await allConsents()).toEqual([]);
  });
});

describe("reading the answer", () => {
  it("shows in the subscriber list: yes for the one who ticked, no for the others", async () => {
    const token = await pending();
    await confirmWith(token, { readingInsights: "yes" });
    outboxFor(testEnv).clear();
    await app.request(
      "/subscribe",
      {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ email: "other@example.test" }),
      },
      testEnv,
    );
    await confirmWith(lastToken(), {});
    const { items } = await listSubscribers(db(), owner);
    expect(items.find((item) => item.email === EMAIL)?.readingInsights).toBe(true);
    expect(items.find((item) => item.email === "other@example.test")?.readingInsights).toBe(false);
  });

  it("lets the newest answer win, so a later no cancels an earlier yes", async () => {
    const token = await pending();
    await confirmWith(token, { readingInsights: "yes" });
    const [row] = await db().select().from(subscribers).where(eq(subscribers.email, EMAIL));
    const id = row?.id ?? "";
    expect((await loadReadingInsights(db(), [id])).has(id)).toBe(true);
    await db()
      .insert(consents)
      .values({
        subscriberId: id,
        level: 2,
        given: false,
        wording: "reading-insights-1",
        source: "confirm_page",
        createdAt: new Date(Date.now() + 1000),
      });
    expect((await loadReadingInsights(db(), [id])).has(id)).toBe(false);
    await db()
      .insert(consents)
      .values({
        subscriberId: id,
        level: 2,
        given: true,
        wording: "reading-insights-1",
        source: "confirm_page",
        createdAt: new Date(Date.now() + 2000),
      });
    expect((await loadReadingInsights(db(), [id])).has(id)).toBe(true);
  });

  it("handles more readers than one query holds", async () => {
    const ids = Array.from({ length: 120 }, (_, index) => `sub_${String(index).padStart(24, "0")}`);
    expect((await loadReadingInsights(db(), ids)).size).toBe(0);
    for (const chunk of [ids.slice(100, 110), ids.slice(110)]) {
      await db()
        .insert(consents)
        .values(
          chunk.map((subscriberId) => ({
            subscriberId,
            level: 2,
            given: true,
            wording: "reading-insights-1",
            source: "confirm_page",
          })),
        );
    }
    expect((await loadReadingInsights(db(), ids)).size).toBe(20);
  });
});
