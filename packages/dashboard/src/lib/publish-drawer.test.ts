import { afterEach, describe, expect, it, vi } from "vitest";
import { publishButtonLabel, publishChecks, runPublish } from "./publish-drawer";

afterEach(() => vi.unstubAllGlobals());

type Call = [string, string, unknown];

/** A fake server. It records every call in order and can refuse one path. */
function fakeServer(refuse?: string) {
  const calls: Call[] = [];
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    const body = init.body ? JSON.parse(String(init.body)) : undefined;
    calls.push([url, String(init.method), body]);
    if (refuse && url.endsWith(refuse)) {
      return new Response(
        JSON.stringify({ error: { code: "conflict", message: "Add a topic first." } }),
        { status: 409, headers: { "content-type": "application/json" } },
      );
    }
    const reply = url.startsWith("/api/v1/issues")
      ? { id: "iss_1", postId: "pst_1", status: "queued" }
      : { id: "pst_1", status: body?.scheduledAt ? "scheduled" : "published" };
    return new Response(JSON.stringify(reply), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  });
  return calls;
}

const SAVED = { subject: "", preview: "" };

describe("runPublish", () => {
  it("publishes a post to the site only, and sends nothing", async () => {
    const calls = fakeServer();
    const result = await runPublish("pst_1", { when: "now", email: null }, SAVED, SAVED);
    expect(calls).toEqual([["/api/v1/posts/pst_1/publish", "POST", {}]]);
    expect(result.post.status).toBe("published");
    expect(result.issue).toBeNull();
    expect(result.emailProblem).toBeNull();
  });

  it("publishes first, then emails the chosen topic", async () => {
    const calls = fakeServer();
    const result = await runPublish(
      "pst_1",
      { when: "now", email: { topicId: "top_1" } },
      SAVED,
      SAVED,
    );
    expect(calls.map(([url]) => url)).toEqual(["/api/v1/posts/pst_1/publish", "/api/v1/issues"]);
    expect(calls[1]?.[2]).toEqual({ postId: "pst_1", topicId: "top_1" });
    expect(result.issue?.id).toBe("iss_1");
  });

  it("schedules a post for a later time and sends no email yet", async () => {
    const calls = fakeServer();
    const result = await runPublish(
      "pst_1",
      { when: "later", scheduledAt: "2027-02-01T09:00:00.000Z" },
      SAVED,
      SAVED,
    );
    expect(calls).toEqual([
      ["/api/v1/posts/pst_1/publish", "POST", { scheduledAt: "2027-02-01T09:00:00.000Z" }],
    ]);
    expect(result.post.status).toBe("scheduled");
  });

  it("saves a changed subject line and preview first, and only the ones that changed", async () => {
    const calls = fakeServer();
    await runPublish(
      "pst_1",
      { when: "now", email: null },
      { subject: "Who pays?", preview: "" },
      { subject: "", preview: "" },
    );
    expect(calls.map(([url, method, body]) => [url, method, body])).toEqual([
      ["/api/v1/posts/pst_1", "PATCH", { emailSubject: "Who pays?" }],
      ["/api/v1/posts/pst_1/publish", "POST", {}],
    ]);
  });

  it("keeps the post live and reports the problem when the email cannot be queued", async () => {
    fakeServer("/api/v1/issues");
    const result = await runPublish(
      "pst_1",
      { when: "now", email: { topicId: "top_1" } },
      SAVED,
      SAVED,
    );
    expect(result.post.status).toBe("published");
    expect(result.issue).toBeNull();
    expect(result.emailProblem).toBe("Add a topic first.");
  });

  it("stops at once when the post cannot be published, so no email is queued", async () => {
    const calls = fakeServer("/publish");
    await expect(
      runPublish("pst_1", { when: "now", email: { topicId: "top_1" } }, SAVED, SAVED),
    ).rejects.toThrow("Add a topic first.");
    expect(calls.map(([url]) => url)).toEqual(["/api/v1/posts/pst_1/publish"]);
  });
});

describe("publishButtonLabel", () => {
  it("names what will happen and who gets it", () => {
    expect(publishButtonLabel({ when: "now", email: false, readers: 0, time: null })).toBe(
      "Publish now",
    );
    expect(publishButtonLabel({ when: "now", email: true, readers: 4210, time: null })).toBe(
      "Publish and send to 4,210 readers",
    );
    expect(publishButtonLabel({ when: "now", email: true, readers: 1, time: null })).toBe(
      "Publish and send to 1 reader",
    );
    expect(publishButtonLabel({ when: "later", email: false, readers: 9, time: "Mon 9:00" })).toBe(
      "Schedule for Mon 9:00",
    );
    expect(publishButtonLabel({ when: "later", email: false, readers: 9, time: null })).toBe(
      "Schedule",
    );
  });
});

const GOOD = {
  title: "Who pays for the press?",
  hasText: true,
  email: false,
  subject: "",
  readers: 12,
  topicChosen: true,
  sender: null,
};

describe("publishChecks", () => {
  const find = (input: object, id: string) =>
    publishChecks({ ...GOOD, ...input }).find((check) => check.id === id);

  it("passes a finished post for the site", () => {
    const checks = publishChecks(GOOD);
    expect(checks.every((check) => check.state === "ok")).toBe(true);
    expect(checks.map((check) => check.id)).toEqual(["title", "text"]);
  });

  it("warns about the default title, and blocks a post with no text", () => {
    expect(find({ title: "Untitled post" }, "title")?.state).toBe("warn");
    expect(find({ title: "  " }, "title")?.state).toBe("warn");
    expect(find({ hasText: false }, "text")?.state).toBe("block");
  });

  it("adds the email checks only when an email will go out", () => {
    const ids = publishChecks({ ...GOOD, email: true }).map((check) => check.id);
    expect(ids).toEqual(["title", "text", "readers", "topic", "subject"]);
  });

  it("blocks an email with nobody to send it to, or with no topic chosen", () => {
    expect(find({ email: true, readers: 0 }, "readers")?.state).toBe("block");
    expect(find({ email: true, topicChosen: false }, "topic")?.state).toBe("block");
    expect(find({ email: true }, "readers")?.state).toBe("ok");
  });

  it("warns when the subject is long, and says the title is used when there is none", () => {
    expect(find({ email: true, subject: "x".repeat(71) }, "subject")?.state).toBe("warn");
    expect(find({ email: true, subject: "Short one" }, "subject")?.state).toBe("ok");
    expect(find({ email: true, subject: "" }, "subject")?.label).toContain("title");
  });

  it("shows the sender domain advice as a warning, and never as a block", () => {
    const sender = { state: "not_verified" as const, message: "Verify the domain in Resend." };
    const check = find({ email: true, sender }, "sender");
    expect(check?.state).toBe("warn");
    expect(check?.label).toBe("Verify the domain in Resend.");
    expect(
      find({ email: true, sender: { state: "ok", message: "Sender is ready." } }, "sender")?.state,
    ).toBe("ok");
  });

  it("gives every check a plain sentence", () => {
    for (const check of publishChecks({ ...GOOD, email: true, title: "", hasText: false })) {
      expect(check.label.length).toBeGreaterThan(5);
      expect(check.label).not.toMatch(/—/);
    }
  });
});
