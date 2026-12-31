import { expect, test } from "@playwright/test";
import { expectAccessible, signInAsOwner, unique } from "./helpers";

test("an agent drafts and asks to publish, nothing goes live, and the owner approves @desktop", async ({
  page,
  playwright,
}) => {
  const title = unique("Agent draft");
  await signInAsOwner(page);

  // The owner makes a key for the agent. Its secret is shown once.
  const made = await page.request.post("/api/v1/keys", {
    data: {
      name: unique("E2E agent"),
      scopes: ["drafts:write", "publish:request", "posts:read"],
      expiresAt: null,
    },
  });
  expect(made.status()).toBe(201);
  const key = (await made.json()) as { id: string; secret: string };
  expect(key.secret).toMatch(/^ap_/);

  try {
    // The agent has no sign-in cookie, only the key.
    const agent = await playwright.request.newContext({
      baseURL: "http://localhost:4321",
      extraHTTPHeaders: { authorization: `Bearer ${key.secret}` },
    });
    const draft = await agent.post("/api/v1/posts", { data: { title } });
    expect(draft.status()).toBe(201);
    const post = (await draft.json()) as { id: string; slug: string; createdBy: string };
    expect(post.createdBy).toBe("agent");

    const ask = await agent.post(`/api/v1/posts/${post.id}/publish`, { data: {} });
    expect(ask.status()).toBe(202);
    // Still a draft: the agent cannot make it live.
    const after = await page.request.get(`/api/v1/posts/${post.id}`);
    expect(((await after.json()) as { status: string }).status).toBe("draft");
    expect((await page.request.get(`/${post.slug}`)).status()).toBe(404);

    // The owner sees the card, with the word "Agent", and the buttons in order.
    await page.goto("/admin/approvals");
    await page.getByRole("button", { name: new RegExp(title) }).click();
    const card = page.getByRole("region", { name: "Request" });
    await expect(card.getByRole("heading", { name: title })).toBeVisible();
    // Who asked is named with the word "Agent", never by colour alone.
    await expect(card.getByText(/Agent/).first()).toBeVisible();
    await expectAccessible(page, "the approvals screen with a request");
    const buttons = (await card.getByRole("button").allInnerTexts()).map(
      (text) => text.trim().split(String.fromCharCode(10))[0],
    );
    // The order for the keyboard and screen readers: Approve, Edit first, Reject.
    expect(buttons.filter((text) => /^(Approve|Edit first|Reject)/.test(text))).toEqual([
      "Approve and publish",
      "Edit first",
      "Reject",
    ]);
    await card.getByRole("button", { name: "Approve" }).click();

    await expect(async () => {
      const res = await page.request.get(`/api/v1/posts/${post.id}`);
      expect(((await res.json()) as { status: string }).status).toBe("published");
    }).toPass({ timeout: 20_000 });
    await agent.dispose();
  } finally {
    await page.request.delete(`/api/v1/keys/${key.id}`);
  }
});
