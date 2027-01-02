import { env } from "cloudflare:test";
import { loadReadingInsights } from "@altpress/core";
import { activityEntries, consents, createDb, eq, settings, subscribers } from "@altpress/db";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { outboxFor } from "../src/email";
import { readPreferencesToken, signPreferencesToken } from "../src/preferences-token";
import { resetDatabase } from "./migrate";

const FINGERPRINT_KEY = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))));
const OTHER_KEY = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))));
const testEnv = {
  ...env,
  ENV: "test",
  SITE_URL: "https://news.example.test",
  FINGERPRINT_KEY,
} as unknown as Env;
const app = createApp();
const db = () => createDb(env.DB);
const EMAIL = "reader@example.test";

let counter = 0;
async function addReader(status = "confirmed", email = EMAIL) {
  counter += 1;
  const id = `sub_${String(counter).padStart(24, "0")}`;
  await db()
    .insert(subscribers)
    .values({
      id,
      email,
      status: status as "confirmed",
      requestedAt: new Date(),
      confirmedAt: status === "confirmed" ? new Date() : null,
    });
  return id;
}

const ask = (email: string) =>
  app.request(
    "/preferences",
    {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ email }),
    },
    testEnv,
  );

const open = (token: string) => app.request(`/preferences/${token}`, {}, testEnv);
const save = (token: string, fields: Record<string, string>) =>
  app.request(
    `/preferences/${token}`,
    {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams(fields),
    },
    testEnv,
  );

const tokenFor = (id: string, now?: Date) => signPreferencesToken(FINGERPRINT_KEY, id, now);
const answers = () => db().select().from(consents);

beforeEach(async () => {
  await resetDatabase();
  outboxFor(testEnv).clear();
  counter = 0;
});

describe("the token", () => {
  const ID = `sub_${"1".padStart(24, "0")}`;

  it("names the reader and works for an hour", async () => {
    const now = new Date("2026-12-23T10:00:00.000Z");
    const token = await signPreferencesToken(FINGERPRINT_KEY, ID, now);
    const inHour = new Date(now.getTime() + 59 * 60_000);
    expect(await readPreferencesToken(FINGERPRINT_KEY, token, inHour)).toEqual({
      subscriberId: ID,
    });
    const late = new Date(now.getTime() + 61 * 60_000);
    expect(await readPreferencesToken(FINGERPRINT_KEY, token, late)).toBe("expired");
  });

  it("is refused when it was changed, signed with another key, or is not a token", async () => {
    const token = await signPreferencesToken(FINGERPRINT_KEY, ID);
    const [id, expires, signature] = token.split(".") as [string, string, string];
    const other = `sub_${"2".padStart(24, "0")}`;
    for (const bad of [
      `${other}.${expires}.${signature}`,
      `${id}.${Number(expires) + 60_000_000}.${signature}`,
      `${id}.${expires}.${signature.slice(0, -1)}x`,
      `${id}.${expires}`,
      `${id}.${expires}.${signature}.extra`,
      `bad.${expires}.${signature}`,
      `${id}.abc.${signature}`,
      "",
      "...",
    ]) {
      expect(await readPreferencesToken(FINGERPRINT_KEY, bad), bad).toBe("invalid");
    }
    expect(await readPreferencesToken(OTHER_KEY, token)).toBe("invalid");
  });

  it("cannot be made from the signature of another use of the key", async () => {
    // The same payload, signed without the "preferences:" label, is not accepted.
    const { fingerprint } = await import("@altpress/crypto");
    const expires = Date.now() + 60_000;
    const forged = `${ID}.${expires}.${await fingerprint(FINGERPRINT_KEY, `${ID}.${expires}`)}`;
    expect(await readPreferencesToken(FINGERPRINT_KEY, forged)).toBe("invalid");
  });
});

describe("asking for the link", () => {
  it("shows a form", async () => {
    const res = await app.request("/preferences", {}, testEnv);
    expect(res.status).toBe(200);
    expect(await res.text()).toContain('<form method="post" action="/preferences">');
  });

  it("tells a new reader where to sign up, on the form and in the answer", async () => {
    // The footer link says "Manage subscription", so people tried to join here. It only mails a link
    // to readers already on the list, so both pages point to the sign-up box on the home page.
    const form = await (await app.request("/preferences", {}, testEnv)).text();
    const answer = await (await ask("new-person@example.test")).text();
    for (const html of [form, answer]) {
      expect(html).toContain("Not on the list yet?");
      expect(html).toContain('<a href="/#subscribe">');
    }
  });

  it("mails one link, to the confirmed reader only, and it opens the page", async () => {
    const id = await addReader();
    const res = await ask(` ${EMAIL.toUpperCase()} `);
    expect(res.status).toBe(200);
    const mails = outboxFor(testEnv).messages;
    expect(mails).toHaveLength(1);
    expect(mails[0]?.to).toBe(EMAIL);
    const token = mails[0]?.text.match(/https:\/\/news\.example\.test\/preferences\/([^\s]+)/)?.[1];
    expect(token).toBeTruthy();
    expect(await readPreferencesToken(FINGERPRINT_KEY, token ?? "")).toEqual({ subscriberId: id });
    expect((await open(token ?? "")).status).toBe(200);
  });

  it("gives the same answer for an address that is not on the list, and sends nothing", async () => {
    await addReader();
    const known = await (await ask(EMAIL)).text();
    outboxFor(testEnv).clear();
    await addReader("pending", "pending@example.test");
    await addReader("unsubscribed", "left@example.test");
    await addReader("bounced", "bounced@example.test");
    for (const email of [
      "nobody@example.test",
      "pending@example.test",
      "left@example.test",
      "bounced@example.test",
      "not an address",
      "",
    ]) {
      const res = await ask(email);
      expect(res.status, email).toBe(200);
      expect(await res.text(), email).toBe(known);
    }
    expect(outboxFor(testEnv).messages).toEqual([]);
  });

  it("sends at most 3 links an hour to one reader, and counts again after the hour", async () => {
    const id = await addReader();
    for (let i = 0; i < 5; i += 1) await ask(EMAIL);
    expect(outboxFor(testEnv).messages).toHaveLength(3);
    // The three entries leave the window: move them back by two hours.
    await db()
      .update(activityEntries)
      .set({ at: new Date(Date.now() - 2 * 3_600_000) })
      .where(eq(activityEntries.targetId, id));
    await ask(EMAIL);
    expect(outboxFor(testEnv).messages).toHaveLength(4);
  });

  it("does not write the address in the log", async () => {
    await addReader();
    await ask(EMAIL);
    const log = await db().select().from(activityEntries);
    expect(JSON.stringify(log)).not.toContain("@");
    expect(log.some((entry) => entry.action === "subscriber.preferences_link_sent")).toBe(true);
  });

  it("stops a network that asks too often, and sends nothing", async () => {
    await addReader();
    const limited = {
      ...testEnv,
      SUBSCRIBE_LIMITER: { limit: async () => ({ success: false }) },
    } as unknown as Env;
    const res = await app.request(
      "/preferences",
      {
        method: "POST",
        headers: {
          "content-type": "application/x-www-form-urlencoded",
          "cf-connecting-ip": "203.0.113.7",
        },
        body: new URLSearchParams({ email: EMAIL }),
      },
      limited,
    );
    expect(res.status).toBe(429);
    expect(res.headers.get("retry-after")).toBe("60");
    expect(outboxFor(testEnv).messages).toEqual([]);
  });

  it("sends nothing when the fingerprint key is missing", async () => {
    await addReader();
    const res = await app.request(
      "/preferences",
      {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ email: EMAIL }),
      },
      { ...testEnv, FINGERPRINT_KEY: "" } as unknown as Env,
    );
    expect(res.status).toBe(200);
    expect(outboxFor(testEnv).messages).toEqual([]);
  });
});

describe("the page for a link", () => {
  it("shows the box unticked for a reader who has not agreed, and ticked for one who has", async () => {
    const id = await addReader();
    const token = await tokenFor(id);
    expect(await (await open(token)).text()).not.toMatch(/checked/);
    await save(token, { readingInsights: "yes" });
    const html = await (await open(token)).text();
    expect(html).toMatch(/name="readingInsights" value="yes" checked>/);
    expect(html).toContain("I can change my mind at any time");
  });

  it("shows the site name as plain text, never as HTML", async () => {
    await db()
      .insert(settings)
      .values({ key: "site.name", value: JSON.stringify("<img src=x onerror=alert(1)> & Co") });
    const html = await (await open(await tokenFor(await addReader()))).text();
    expect(html).not.toContain("<img");
    expect(html).toContain("&#60;img src=x onerror=alert(1)&#62; &#38; Co");
  });

  it("saves nothing when the page is only looked at", async () => {
    const id = await addReader();
    await open(await tokenFor(id));
    expect(await answers()).toEqual([]);
  });

  it("answers 404 for a changed link, 410 for an old one", async () => {
    const id = await addReader();
    const token = await tokenFor(id);
    expect((await open(`${token}x`)).status).toBe(404);
    expect((await save(`${token}x`, { readingInsights: "yes" })).status).toBe(404);
    const old = await tokenFor(id, new Date(Date.now() - 2 * 3_600_000));
    expect((await open(old)).status).toBe(410);
    expect((await save(old, { readingInsights: "yes" })).status).toBe(410);
    expect(await answers()).toEqual([]);
  });
});

describe("saving the choice", () => {
  it("saves a yes, then a no, and the newest counts", async () => {
    const id = await addReader();
    const token = await tokenFor(id);
    expect((await save(token, { readingInsights: "yes" })).status).toBe(200);
    expect((await loadReadingInsights(db(), [id])).has(id)).toBe(true);
    const res = await save(token, {});
    expect(res.status).toBe(200);
    expect(await res.text()).toContain("You still get every email");
    expect((await loadReadingInsights(db(), [id])).has(id)).toBe(false);
    const rows = await answers();
    expect(rows.map((row) => row.given)).toEqual([true, false]);
    expect(
      rows.every(
        (row) => row.source === "preferences_page" && row.wording === "reading-insights-2",
      ),
    ).toBe(true);
    const log = await db().select().from(activityEntries);
    expect(log.map((entry) => entry.action)).toContain("subscriber.consent_withdrawn");
    expect(JSON.stringify(log)).not.toContain("@");
  });

  it("does not save the same answer twice", async () => {
    const id = await addReader();
    const token = await tokenFor(id);
    await save(token, { readingInsights: "yes" });
    await save(token, { readingInsights: "yes" });
    await save(await tokenFor(id), { readingInsights: "yes" });
    expect(await answers()).toHaveLength(1);
    const other = await addReader("confirmed", "other@example.test");
    await save(await tokenFor(other), {});
    expect(await answers()).toHaveLength(1);
  });

  it("counts only the value the box sends", async () => {
    const id = await addReader();
    for (const value of ["on", "true", "YES", ""]) {
      await save(await tokenFor(id), { readingInsights: value });
    }
    expect(await answers()).toEqual([]);
  });

  it("changes only the reader the link is for", async () => {
    const first = await addReader();
    const second = await addReader("confirmed", "second@example.test");
    await save(await tokenFor(first), { readingInsights: "yes" });
    const yes = await loadReadingInsights(db(), [first, second]);
    expect([...yes]).toEqual([first]);
  });

  it("refuses a reader who left or never confirmed, even with a good link", async () => {
    const left = await addReader("unsubscribed");
    const pending = await addReader("pending", "pending@example.test");
    for (const id of [left, pending]) {
      expect((await save(await tokenFor(id), { readingInsights: "yes" })).status).toBe(404);
    }
    expect(await answers()).toEqual([]);
  });
});
