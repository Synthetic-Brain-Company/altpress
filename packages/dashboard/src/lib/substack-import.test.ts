import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiProblem } from "./settings-api";
import {
  importApi,
  importPosts,
  type ListedPost,
  type Outcome,
  outcomeSummary,
  type PostResult,
  type PostToSend,
  pictureNote,
  STOP_AFTER_FAILURES,
} from "./substack-import";

afterEach(() => vi.unstubAllGlobals());

const post = (n: number): ListedPost => ({
  sourceId: `${n}.post-${n}`,
  title: `Post ${n}`,
  subtitle: "",
  slug: `post-${n}`,
});
const posts = (count: number) => Array.from({ length: count }, (_, i) => post(i + 1));
const added = (extra: Partial<PostResult> = {}): PostResult => ({
  postId: "pst_x",
  created: true,
  pictures: { copied: 0, failed: 0, skipped: 0 },
  ...extra,
});
const html = async (item: ListedPost) => `<p>${item.title}</p>`;

describe("importPosts", () => {
  it("sends every post in order, with its HTML, and reports each one", async () => {
    const sent: PostToSend[] = [];
    const progress: [number, string][] = [];
    const result = await importPosts(
      posts(3),
      html,
      async (body) => {
        sent.push(body);
        return added();
      },
      (done, outcome) => progress.push([done, outcome.status]),
    );
    expect(result.stopped).toBe("none");
    expect(sent).toEqual([
      {
        sourceId: "1.post-1",
        title: "Post 1",
        subtitle: "",
        slug: "post-1",
        html: "<p>Post 1</p>",
      },
      {
        sourceId: "2.post-2",
        title: "Post 2",
        subtitle: "",
        slug: "post-2",
        html: "<p>Post 2</p>",
      },
      {
        sourceId: "3.post-3",
        title: "Post 3",
        subtitle: "",
        slug: "post-3",
        html: "<p>Post 3</p>",
      },
    ]);
    expect(progress).toEqual([
      [1, "added"],
      [2, "added"],
      [3, "added"],
    ]);
  });

  it("says a post was already there", async () => {
    const { outcomes } = await importPosts(
      posts(1),
      html,
      async () => added({ created: false }),
      () => {},
    );
    expect(outcomes[0]?.status).toBe("already");
  });

  it("tries a post once more after a network problem, and only then", async () => {
    let calls = 0;
    const flaky = async () => {
      calls += 1;
      if (calls === 1) throw new ApiProblem("network_error", "No connection.", null);
      return added();
    };
    const { outcomes } = await importPosts(posts(1), html, flaky, () => {});
    expect(outcomes[0]?.status).toBe("added");
    expect(calls).toBe(2);

    let tries = 0;
    const down = async () => {
      tries += 1;
      throw new ApiProblem("network_error", "No connection.", null);
    };
    const failed = await importPosts(posts(1), html, down, () => {});
    expect(tries).toBe(2);
    expect(failed.outcomes[0]).toMatchObject({ status: "failed", message: "No connection." });

    let other = 0;
    const refused = async () => {
      other += 1;
      throw new ApiProblem("invalid_input", "The content is too long.", "content");
    };
    const refusedResult = await importPosts(posts(1), html, refused, () => {});
    expect(other).toBe(1);
    expect(refusedResult.outcomes[0]?.message).toBe("The content is too long.");
  });

  it("keeps going after one post fails, and says which one", async () => {
    const send = async (body: PostToSend) => {
      if (body.sourceId === "2.post-2") throw new ApiProblem("invalid_input", "Too long.", null);
      return added();
    };
    const { outcomes, stopped } = await importPosts(posts(3), html, send, () => {});
    expect(stopped).toBe("none");
    expect(outcomes.map((item) => item.status)).toEqual(["added", "failed", "added"]);
  });

  it("reports a post it cannot read from the zip, without sending it", async () => {
    const send = vi.fn(async () => added());
    const { outcomes } = await importPosts(
      posts(1),
      async () => {
        throw new Error("a damaged file");
      },
      send,
      () => {},
    );
    expect(send).not.toHaveBeenCalled();
    expect(outcomes[0]).toMatchObject({
      status: "failed",
      message: "We could not read this post from the zip file.",
    });
  });

  it("stops when several posts in a row fail, and starts counting again after a good one", async () => {
    const bad = async () => {
      throw new ApiProblem("not_allowed", "Only the owner can import posts.", null);
    };
    const send = vi.fn(bad);
    const result = await importPosts(posts(10), html, send, () => {});
    expect(result.stopped).toBe("failures");
    expect(result.outcomes).toHaveLength(STOP_AFTER_FAILURES);
    expect(send).toHaveBeenCalledTimes(STOP_AFTER_FAILURES);

    // Failures with a good post between them do not stop it.
    const pattern = (body: PostToSend) => {
      const n = Number(body.sourceId.split(".")[0]);
      if (n % 3 === 0) return Promise.resolve(added());
      return Promise.reject(new ApiProblem("invalid_input", "Too long.", null));
    };
    const mixed = await importPosts(posts(9), html, pattern, () => {});
    expect(mixed.stopped).toBe("none");
    expect(mixed.outcomes).toHaveLength(9);
  });

  it("can be stopped between posts", async () => {
    const control = new AbortController();
    const send = vi.fn(async () => {
      control.abort();
      return added();
    });
    const result = await importPosts(posts(5), html, send, () => {}, control.signal);
    expect(result.stopped).toBe("cancelled");
    expect(result.outcomes).toHaveLength(1);
    expect(send).toHaveBeenCalledTimes(1);
  });
});

describe("outcomeSummary and pictureNote", () => {
  const outcome = (status: Outcome["status"], failed = 0, skipped = 0): Outcome => ({
    sourceId: "x",
    title: "x",
    status,
    pictures: { copied: 1, failed, skipped },
    message: null,
  });

  it("counts what was added, what was there and what failed", () => {
    expect(outcomeSummary([outcome("added")])).toBe("1 post added as drafts.");
    expect(outcomeSummary([outcome("added"), outcome("added"), outcome("already")])).toBe(
      "2 posts added as drafts, 1 was already there.",
    );
    expect(outcomeSummary([outcome("already"), outcome("already"), outcome("failed")])).toBe(
      "0 posts added as drafts, 2 were already there, 1 could not be imported.",
    );
  });

  it("warns about pictures that did not come across", () => {
    expect(pictureNote([outcome("added"), outcome("added")])).toBe("");
    expect(pictureNote([outcome("added", 1)])).toBe(
      "1 picture could not be copied and was left out. Look for the gaps before you publish.",
    );
    expect(pictureNote([outcome("added", 2, 1), outcome("added", 1)])).toContain("4 pictures");
  });
});

describe("importApi", () => {
  it("posts the post as JSON to the import route and gives back the data", async () => {
    const fetchMock = vi.fn(
      async () => new Response(JSON.stringify({ data: added() }), { status: 201 }),
    );
    vi.stubGlobal("fetch", fetchMock);
    const body = { sourceId: "1.a", title: "A", subtitle: "", slug: "a", html: "<p>x</p>" };
    expect(await importApi.sendPost(body)).toEqual(added());
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/v1/imports/substack/posts",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify(body),
        credentials: "same-origin",
      }),
    );
  });
});
