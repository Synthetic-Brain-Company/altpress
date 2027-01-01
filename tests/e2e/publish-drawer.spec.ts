import { expect, type Page, test } from "@playwright/test";
import { expectAccessible, signInAsOwner, unique, watchProblems } from "./helpers";

// The publish drawer (D-161): Publish opens a drawer that asks where the post goes, who gets the
// email and when, shows the checks, and ends in one button that names what will happen.

async function newPost(page: Page, title?: string) {
  await signInAsOwner(page);
  await page.getByRole("button", { name: "New post" }).first().click();
  await expect(page).toHaveURL(/\/admin\/posts\/pst_/);
  await expect(page.locator('.ProseMirror[contenteditable="true"]')).toBeVisible();
  if (title) await page.getByRole("textbox", { name: "Title", exact: true }).fill(title);
}

async function type(page: Page, words: string) {
  await page.locator(".ProseMirror").click();
  await page.keyboard.type(words);
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
}

test("a post with no text cannot be published, and Escape closes the drawer", async ({ page }) => {
  const problems = watchProblems(page);
  await newPost(page, unique("Empty post"));
  const publish = page.getByRole("button", { name: "Publish", exact: true });
  await publish.click();

  const drawer = page.getByRole("dialog", { name: "Publish this post" });
  await expect(drawer).toBeVisible();
  await expect(drawer.getByText("The post has no text yet")).toBeVisible();
  // A status is a word and an icon, never colour alone.
  await expect(drawer.getByText("Fix first.")).toBeVisible();
  await expect(drawer.getByRole("button", { name: "Publish now" })).toBeDisabled();
  await expectAccessible(page, "the publish drawer");

  await page.keyboard.press("Escape");
  await expect(drawer).toBeHidden();
  await expect(publish).toBeFocused();
  expect(problems).toEqual([]);
});

test("Schedule opens the drawer on a set time, and the button names the time", async ({ page }) => {
  await newPost(page, unique("Later post"));
  await type(page, "Words for a post that waits.");
  await page.getByRole("button", { name: "Schedule", exact: true }).click();

  const drawer = page.getByRole("dialog", { name: "Publish this post" });
  await expect(drawer.getByRole("radio", { name: "At a set time" })).toBeChecked();
  await expect(drawer.getByLabel("Publish at")).toBeVisible();
  await expect(drawer.getByRole("button", { name: /^Schedule for / })).toBeEnabled();
  // An email needs a live post, so the drawer says why it is off.
  await expect(drawer.getByRole("radio", { name: /Site and email/ })).toBeDisabled();

  await drawer.getByRole("button", { name: /^Schedule for / }).click();
  await expect(drawer).toBeHidden();
  await expect(page.getByText(/Scheduled for/)).toBeVisible();
});

test("Site and email names the readers, asks for the topic, publishes, then queues the email", async ({
  page,
}) => {
  const problems = watchProblems(page);
  // The readers of the shared test site depend on other journeys, so the numbers are set here.
  await page.route("**/api/v1/subscribers/count", (route) =>
    route.fulfill({
      json: {
        total: 4210,
        byStatus: { confirmed: 4210, pending: 0, unsubscribed: 0, bounced: 0, complained: 0 },
      },
    }),
  );
  await page.route("**/api/v1/topics", (route) =>
    route.fulfill({
      json: {
        data: [
          {
            id: "top_a",
            name: "Weekly letter",
            description: "",
            defaultSubscription: "opt_in",
            createdAt: "2027-01-01T00:00:00Z",
          },
          {
            id: "top_b",
            name: "Big news only",
            description: "",
            defaultSubscription: "opt_out",
            createdAt: "2027-01-01T00:00:00Z",
          },
        ],
      },
    }),
  );
  await page.route("**/api/v1/issues/sender-check", (route) =>
    route.fulfill({
      json: {
        state: "not_verified",
        domain: "example.com",
        message: "Verify your domain in Resend.",
      },
    }),
  );
  await page.route(/\/api\/v1\/issues\?/, (route) =>
    route.fulfill({ json: { data: [], nextCursor: null } }),
  );
  const sent: unknown[] = [];
  await page.route(/\/api\/v1\/issues$/, async (route) => {
    sent.push(route.request().postDataJSON());
    await route.fulfill({
      status: 201,
      json: {
        id: "iss_fake",
        postId: "x",
        postTitle: "x",
        status: "queued",
        scheduledFor: null,
        sentAt: null,
        recipientCount: null,
        failure: "",
        createdAt: "2027-01-01T00:00:00Z",
      },
    });
  });

  const title = unique("Emailed post");
  await newPost(page, title);
  await type(page, "Words for the readers.");
  await page.getByRole("button", { name: "Publish", exact: true }).click();

  const drawer = page.getByRole("dialog", { name: "Publish this post" });
  await expect(drawer.getByRole("button", { name: "Publish now" })).toBeEnabled();
  await drawer.getByRole("radio", { name: /Site and email/ }).check();

  // Two topics: nothing is chosen for the writer.
  const main = drawer.getByRole("button", { name: "Publish and send to 4,210 readers" });
  await expect(main).toBeDisabled();
  await expect(drawer.getByText("Choose which topic gets this email.")).toBeVisible();
  await expect(drawer.getByText("Verify your domain in Resend.")).toBeVisible();

  await drawer.getByLabel("Topic").selectOption("top_b");
  await drawer.getByLabel("Subject line").fill("A better subject");
  await expect(main).toBeEnabled();
  await expectAccessible(page, "the publish drawer with email choices");
  await main.click();

  await expect(drawer).toBeHidden();
  await expect(page.getByText("Published", { exact: true })).toBeVisible();
  expect(sent).toEqual([{ postId: expect.stringMatching(/^pst_/), topicId: "top_b" }]);

  // The subject line was saved on the post: the SEO tab of the side panel shows it.
  await page.getByRole("button", { name: "Settings" }).click();
  const panel = page.getByRole("complementary", { name: "Post panel" });
  await panel.getByRole("tab", { name: "SEO" }).click();
  await expect(panel.getByLabel("Subject line")).toHaveValue("A better subject");
  expect(problems).toEqual([]);
});

test("agent words are flagged in the drawer, and Accept clears the flag without blocking", async ({
  page,
}) => {
  await newPost(page, unique("Agent words post"));
  await type(page, "A line the writer typed.");
  // Put agent-marked text in the post, the way the agent tools do (D-126).
  await page.evaluate(async () => {
    const id = location.pathname.split("/").pop();
    const get = await fetch(`/api/v1/posts/${id}`);
    const post = (await get.json()) as { content: { content: unknown[] } };
    post.content.content.push({
      type: "paragraph",
      content: [{ type: "text", text: "Words an agent wrote.", marks: [{ type: "agent" }] }],
    });
    await fetch(`/api/v1/posts/${id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ content: post.content }),
    });
  });
  await page.reload();
  await expect(page.locator('.ProseMirror[contenteditable="true"]')).toBeVisible();

  await page.getByRole("button", { name: "Publish", exact: true }).click();
  const drawer = page.getByRole("dialog", { name: "Publish this post" });
  await expect(
    drawer.getByText(/1 part of this post still has words an agent wrote/),
  ).toBeVisible();
  // It is advice only: the main button still works.
  await expect(drawer.getByRole("button", { name: "Publish now" })).toBeEnabled();

  await drawer.getByRole("button", { name: "Accept agent text" }).click();
  await expect(drawer.getByText(/still has words an agent wrote/)).toHaveCount(0);
  await expect(drawer.getByRole("button", { name: "Publish now" })).toBeEnabled();
});
