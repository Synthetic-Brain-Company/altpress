import { env } from "cloudflare:test";
import { type Actor, createDraft, publishPost, unpublishPost, updatePost } from "@altpress/core";
import { activityEntries, createDb } from "@altpress/db";
import { beforeEach, describe, expect, it } from "vitest";
import { resetDatabase } from "./migrate";

// The address of a draft follows its title until the writer types an address by hand, or the post
// goes live (D-156). Before, a post made as "Untitled post" kept /untitled-post for good.

const db = () => createDb(env.DB);
const draft = async (title: string) => (await createDraft(db(), owner, { title })).post;
const owner: Actor = { type: "user", id: "usr_00000000000000000000000a", role: "owner" };

beforeEach(resetDatabase);

describe("the address of a draft that was never live", () => {
  it("follows the title when the title changes", async () => {
    const post = await draft("Untitled post");
    expect(post.slug).toBe("untitled-post");
    const renamed = await updatePost(db(), owner, post.id, {
      title: "A new beginning in the email world",
    });
    expect(renamed.slug).toBe("a-new-beginning-in-the-email-world");
    const again = await updatePost(db(), owner, post.id, { title: "A second thought" });
    expect(again.slug).toBe("a-second-thought");
  });

  it("stays when only the text changes", async () => {
    const post = await draft("Same title");
    const edited = await updatePost(db(), owner, post.id, { subtitle: "Only the subtitle" });
    expect(edited.slug).toBe("same-title");
  });

  it("keeps an address the writer typed by hand", async () => {
    const post = await draft("Untitled post");
    await updatePost(db(), owner, post.id, { slug: "my-own-address" });
    const renamed = await updatePost(db(), owner, post.id, { title: "Something else" });
    expect(renamed.slug).toBe("my-own-address");
  });

  it("uses the address in the same request when both are sent", async () => {
    const post = await draft("Untitled post");
    const both = await updatePost(db(), owner, post.id, { title: "Fresh title", slug: "picked" });
    expect(both.slug).toBe("picked");
  });

  it("takes a number when another post already has the address", async () => {
    await draft("Taken title");
    const post = await draft("Untitled post");
    const renamed = await updatePost(db(), owner, post.id, { title: "Taken title" });
    expect(renamed.slug).toBe("taken-title-2");
    // An address with a number still counts as made from the title.
    const next = await updatePost(db(), owner, post.id, { title: "Free title" });
    expect(next.slug).toBe("free-title");
  });

  it("does not move when the new title makes the same address", async () => {
    const post = await draft("Same Words");
    const renamed = await updatePost(db(), owner, post.id, { title: "same words!" });
    expect(renamed.slug).toBe("same-words");
  });

  it("writes the address to the activity log only when it changed", async () => {
    const post = await draft("Untitled post");
    await updatePost(db(), owner, post.id, { title: "A different title" });
    await updatePost(db(), owner, post.id, { subtitle: "text" });
    const updates = (await db().select().from(activityEntries)).filter(
      (entry) => entry.action === "post.updated",
    );
    expect(updates[0]?.details).toContain('"slug"');
    expect(updates[1]?.details).not.toContain('"slug"');
  });
});

describe("the address of a post that is or was live", () => {
  it("does not change with the title while the post is live", async () => {
    const post = await draft("Going live");
    await publishPost(db(), owner, post.id);
    const renamed = await updatePost(db(), owner, post.id, { title: "A new headline" });
    expect(renamed.slug).toBe("going-live");
  });

  it("does not change after the post is taken down, because links were shared", async () => {
    const post = await draft("Was live");
    await publishPost(db(), owner, post.id);
    await unpublishPost(db(), owner, post.id);
    const renamed = await updatePost(db(), owner, post.id, { title: "Back as a draft" });
    expect(renamed.slug).toBe("was-live");
  });
});
