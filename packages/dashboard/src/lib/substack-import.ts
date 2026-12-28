import { ApiProblem, call } from "./settings-api";

/** One post as the server wants it. The HTML is sent as it is in the zip: the server cleans it. */
export interface PostToSend {
  sourceId: string;
  title: string;
  subtitle: string;
  slug: string;
  html: string;
  /** The date on Substack, when the post has one. Left out of the body for a draft. */
  publishedAt?: string;
}

export interface PostResult {
  postId: string;
  /** The old Substack address that goes to the post once it is published, or null. */
  redirect?: string | null;
  created: boolean;
  pictures: { copied: number; failed: number; skipped: number };
}

export const importApi = {
  sendPost: (post: PostToSend) =>
    call<{ data: PostResult }>(
      "/substack/posts",
      { method: "POST", body: JSON.stringify(post) },
      "/api/v1/imports",
    ).then((answer) => answer.data),
};

export interface Outcome {
  sourceId: string;
  title: string;
  status: "added" | "already" | "failed";
  /** Only the WordPress import sets it, so its summary can count pages apart. */
  type?: "post" | "page";
  pictures: { copied: number; failed: number; skipped: number };
  message: string | null;
}

export interface ListedPost {
  sourceId: string;
  title: string;
  subtitle: string;
  slug: string;
  /** The date on Substack as an ISO text, or null for a draft. */
  date?: string | null;
}

/** After this many posts fail one after the other, the import stops. Something is wrong for all of them. */
export const STOP_AFTER_FAILURES = 3;

const NO_PICTURES = { copied: 0, failed: 0, skipped: 0 };

/**
 * Sends the posts one at a time, in order. A post that failed on the network is tried once more.
 * A run can be repeated: the server knows the posts it has, so nothing is added twice.
 */
export async function importPosts<P extends ListedPost>(
  posts: P[],
  readHtml: (post: P) => Promise<string>,
  send: (post: PostToSend) => Promise<PostResult>,
  onProgress: (done: number, outcome: Outcome) => void,
  signal?: AbortSignal,
): Promise<{ outcomes: Outcome[]; stopped: "none" | "cancelled" | "failures" }> {
  const outcomes: Outcome[] = [];
  let failuresInARow = 0;
  for (const post of posts) {
    if (signal?.aborted) return { outcomes, stopped: "cancelled" };
    let outcome: Outcome;
    try {
      const html = await readHtml(post);
      const body = {
        sourceId: post.sourceId,
        title: post.title,
        subtitle: post.subtitle,
        slug: post.slug,
        html,
        ...(post.date ? { publishedAt: post.date } : {}),
      };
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
        message:
          error instanceof ApiProblem
            ? error.message
            : "We could not read this post from the zip file.",
      };
    }
    outcomes.push(outcome);
    failuresInARow = outcome.status === "failed" ? failuresInARow + 1 : 0;
    onProgress(outcomes.length, outcome);
    if (failuresInARow >= STOP_AFTER_FAILURES) return { outcomes, stopped: "failures" };
  }
  return { outcomes, stopped: "none" };
}

function count(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}

/** One plain sentence about what happened. */
export function outcomeSummary(outcomes: Outcome[]): string {
  const added = outcomes.filter((item) => item.status === "added").length;
  const already = outcomes.filter((item) => item.status === "already").length;
  const failed = outcomes.filter((item) => item.status === "failed").length;
  const parts = [`${count(added, "post", "posts")} added as drafts`];
  if (already > 0) parts.push(`${already} ${already === 1 ? "was" : "were"} already there`);
  if (failed > 0) parts.push(`${failed} could not be imported`);
  return `${parts.join(", ")}.`;
}

/** A note about pictures that did not come across, or an empty text. */
export function pictureNote(outcomes: Outcome[]): string {
  const lost = outcomes.reduce(
    (sum, item) => sum + item.pictures.failed + item.pictures.skipped,
    0,
  );
  if (lost === 0) return "";
  return `${count(lost, "picture", "pictures")} could not be copied and was left out. Look for the gaps before you publish.`;
}
