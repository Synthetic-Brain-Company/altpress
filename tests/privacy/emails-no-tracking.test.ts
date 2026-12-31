import { env } from "cloudflare:test";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../../apps/worker/src/app";
import { outboxFor } from "../../apps/worker/src/email";
import { resetDatabase } from "../../apps/worker/test/migrate";
import { renderEmail } from "../../packages/editor/src/index";

// CLAUDE.md > Hard rule 4: reader-level tracking (a personal pixel, personal link codes) runs only
// for a subscriber who gave level-2 consent. Level 2 is not built, so no email may carry either.
// One newsletter is one broadcast with the same HTML for everyone, so it cannot hold a personal
// code. The only counting is per issue, in links that hold the issue and a number (D-091).

const testEnv = {
  ...env,
  ENV: "test",
  SITE_URL: "https://news.example.test",
} as unknown as Env;
const app = createApp();

const para = (...content: unknown[]) => ({ type: "paragraph", content });
const link = (text: string, href: string) => ({
  type: "text",
  text,
  marks: [{ type: "link", attrs: { href } }],
});
const post = {
  type: "doc",
  content: [
    para({ type: "text", text: "Hello." }),
    para(link("A story", "https://other.example.com/story?utm_source=x&id=7")),
    para(link("The same story", "https://other.example.com/story?utm_source=x&id=7")),
    para(link("Another", "https://third.example.org/a")),
  ],
};

const render = (extra: Record<string, unknown> = {}) =>
  renderEmail({
    title: "This week",
    doc: post,
    siteName: "Example Press",
    origin: "https://news.example.test",
    postUrl: "https://news.example.test/this-week",
    ...extra,
  });

beforeEach(async () => {
  await resetDatabase();
  outboxFor(testEnv).clear();
});

describe("a newsletter email", () => {
  it("has no picture at all when the post has none, so no pixel", () => {
    for (const email of [render(), render({ trackIssueId: "iss_abc123" })]) {
      expect(email.html).not.toMatch(/<img\b/i);
      expect(email.html).not.toMatch(/background(-image)?\s*:\s*url/i);
      expect(email.html).not.toMatch(/<(iframe|script|link|video|audio|object|embed)\b/i);
    }
  });

  it("sends the same HTML to everyone: it is made once, with nothing about a reader", () => {
    expect(render({ trackIssueId: "iss_abc123" }).html).toBe(
      render({ trackIssueId: "iss_abc123" }).html,
    );
    expect(Object.keys(render({ trackIssueId: "iss_abc123" })).sort()).toEqual([
      "html",
      "links",
      "text",
    ]);
  });

  it("counts a link only by the issue and the number of the link, never by a reader", () => {
    const email = render({ trackIssueId: "iss_abc123" });
    const hrefs = [...email.html.matchAll(/<a href="([^"]*)"/g)].map((match) => match[1] ?? "");
    const counted = hrefs.filter((href) => href.includes("/e/c/"));
    expect(counted.length).toBeGreaterThanOrEqual(2);
    for (const href of counted) {
      expect(href).toMatch(/^https:\/\/news\.example\.test\/e\/c\/iss_abc123\/[1-9][0-9]*$/);
    }
    // The same address twice is one number; a different one is another.
    expect(new Set(counted).size).toBe(email.links.length);
    expect(email.html).not.toContain("utm_source");
    expect(email.html).not.toContain("other.example.com");
    expect(email.links).toContain("https://other.example.com/story?utm_source=x&id=7");
    expect(email.links).toContain("https://third.example.org/a");
  });

  it("changes no link when the issue is not given", () => {
    const email = render();
    expect(email.html).toContain("https://other.example.com/story?utm_source=x&amp;id=7");
    expect(email.html).not.toContain("/e/c/");
    expect(email.links).toEqual([]);
  });
});

describe("the confirm email", () => {
  it("has one link, to the confirm page, and no picture or tracking", async () => {
    await app.request(
      "/subscribe",
      {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ email: "reader@example.test" }),
      },
      testEnv,
    );
    const mail = outboxFor(testEnv).messages.at(-1);
    expect(mail).toBeTruthy();
    const all = `${mail?.text ?? ""}\n${(mail as { html?: string } | undefined)?.html ?? ""}`;
    const urls = [...new Set(all.match(/https?:\/\/[^\s"'<>)]+/g) ?? [])];
    for (const url of urls)
      expect(url, url).toMatch(/^https:\/\/news\.example\.test\/(confirm|unsubscribe)\//);
    expect(all).not.toMatch(/<img\b|\/e\/c\/|[?&](utm_|ref=|uid=|sid=)/i);
  });
});
