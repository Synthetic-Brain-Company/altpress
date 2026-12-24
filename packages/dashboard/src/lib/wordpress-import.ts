import { wordpressPosts } from "@altpress/importers";
import { ApiProblem, call } from "./settings-api";
import { type Outcome, type PostResult, STOP_AFTER_FAILURES } from "./substack-import";

/** One post as the server wants it. The HTML is sent as the file has it: the server cleans it. */
export interface WordpressPostToSend {
  siteUrl: string;
  sourceId: string;
  title: string;
  slug: string;
  path: string;
  tags: string[];
  category: string | null;
  html: string;
  /** The date on WordPress, when the post has one. Left out of the body for a draft. */
  publishedAt?: string;
}

export const wordpressApi = {
  sendPost: (post: WordpressPostToSend) =>
    call<{ data: PostResult }>(
      "/wordpress/posts",
      { method: "POST", body: JSON.stringify(post) },
      "/api/v1/imports",
    ).then((answer) => answer.data),
};

const NO_PICTURES = { copied: 0, failed: 0, skipped: 0 };

/**
 * Reads the file again, one post at a time, and sends each post. Only one post is in memory, so a
 * file of hundreds of megabytes is fine. A post that failed on the network is tried once more. A run
 * can be repeated: the server knows the posts it has, so nothing is added twice.
 */
export async function importWordpressPosts(
  file: Blob,
  siteUrl: string,
  send: (post: WordpressPostToSend) => Promise<PostResult>,
  onProgress: (done: number, outcome: Outcome) => void,
  signal?: AbortSignal,
): Promise<{ outcomes: Outcome[]; stopped: "none" | "cancelled" | "failures" }> {
  const outcomes: Outcome[] = [];
  let failuresInARow = 0;
  try {
    for await (const post of wordpressPosts(file)) {
      if (signal?.aborted) return { outcomes, stopped: "cancelled" };
      const body: WordpressPostToSend = {
        siteUrl,
        sourceId: post.sourceId,
        title: post.title,
        slug: post.slug,
        path: post.path,
        tags: post.tags,
        category: post.category,
        html: post.html,
        ...(post.date ? { publishedAt: post.date } : {}),
      };
      let outcome: Outcome;
      try {
        let result: PostResult;
        try {
          result = await send(body);
        } catch (error) {
          if (!(error instanceof ApiProblem) || error.code !== "network_error") throw error;
          result = await send(body);
        }
        outcome = {
          sourceId: post.sourceId,
          title: post.title,
          status: result.created ? "added" : "already",
          pictures: result.pictures,
          message: null,
        };
      } catch (error) {
        outcome = {
          sourceId: post.sourceId,
          title: post.title,
          status: "failed",
          pictures: NO_PICTURES,
          message: error instanceof ApiProblem ? error.message : "This post could not be imported.",
        };
      }
      outcomes.push(outcome);
      failuresInARow = outcome.status === "failed" ? failuresInARow + 1 : 0;
      onProgress(outcomes.length, outcome);
      if (failuresInARow >= STOP_AFTER_FAILURES) return { outcomes, stopped: "failures" };
    }
  } catch {
    // The file could not be read to the end. What was sent stays; the writer is told to try again.
    return { outcomes, stopped: "failures" };
  }
  return { outcomes, stopped: "none" };
}
