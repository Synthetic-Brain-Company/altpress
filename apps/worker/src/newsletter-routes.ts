import {
  type AiRun,
  type LetterResearch,
  type LetterSource,
  MAX_LETTER_POSTS,
  type ModelProvider,
  runNewsletter,
  type ToneSample,
  workersAiProvider,
} from "@altpress/agents";
import {
  CoreError,
  checkImages,
  checkLinks,
  deleteLetterForGood,
  deleteNewsletterDraft,
  emptyLetterTrash,
  getNewsletterDraft,
  getPost,
  getResearchPack,
  listDeletedLetters,
  listNewsletterDrafts,
  type NewsletterDraft,
  recentSentLetters,
  restoreNewsletterDraft,
} from "@altpress/core";
import { createDb } from "@altpress/db";
import { extractImages, extractLinks, renderText } from "@altpress/editor";
import { Hono } from "hono";
import { z } from "zod";
import { newsletterGuard, type OwnerEnvironment } from "./owner-guard";
import { siteOrigin } from "./reader";

function error(code: string, message: string, field: string | null = null) {
  return { error: { code, message, field } };
}

const runBody = z
  .object({
    postIds: z.array(z.string().min(1).max(64)).min(1).max(MAX_LETTER_POSTS),
    note: z.string().max(2000).optional(),
    researchPackId: z.string().min(1).max(64).optional(),
  })
  .strict();

/** How much of a post or a past letter the model reads. */
const POST_CHARACTERS = 4000;
const TONE_CHARACTERS = 2000;
const TONE_LETTERS = 2;
/** How much of a research pack the model reads. */
const MAX_RESEARCH_FACTS = 20;
const FACT_CHARACTERS = 600;

/** The name a source goes by: its title, or else its site. */
function sourceName(source: { title: string; url: string; n: number }): string {
  const title = source.title.trim();
  if (title !== "") return title.slice(0, 120);
  try {
    return new URL(source.url).hostname.replace(/^www\./, "");
  } catch {
    return `Source ${source.n}`;
  }
}

export interface NewsletterRouteOptions {
  /** Tests give a fake model. The real one is Workers AI through AI Gateway. */
  model?: (env: Env) => ModelProvider;
  /** Tests give a fake. The link check asks other sites with the real `fetch` (D-137). */
  linkFetch?: typeof fetch;
}

function draftBody(draft: NewsletterDraft) {
  return {
    id: draft.id,
    postId: draft.postId,
    title: draft.title,
    note: draft.note,
    subjects: draft.subjects,
    previews: draft.previews,
    sourcePostIds: draft.sourcePostIds,
    researchPackId: draft.researchPackId,
    createdAt: draft.createdAt.toISOString(),
  };
}

const REFUSALS = {
  paused: {
    code: "agent_paused",
    status: 409,
    message: "The Newsletter writing agent is paused. Turn it on in Agents, then try again.",
  },
  budget_reached: {
    code: "agent_budget_reached",
    status: 409,
    message:
      "The Newsletter writing agent used its budget for this month. Raise it in Agents, then try again.",
  },
  model_failed: {
    code: "model_failed",
    status: 502,
    message: "The writing step did not work. Try again in a minute.",
  },
  model_bad_reply: {
    code: "model_bad_reply",
    status: 502,
    message: "The writing step gave an answer we could not read. Try again.",
  },
} as const;

/**
 * The Newsletter writing agent at /api/v1/newsletter-drafts (D-117). Owner and editor, never a key.
 * It reads posts that are already in AltPress and writes a draft post. It cannot publish, send or
 * delete, it has no key, and it does not read the web.
 */
export function newsletterRoutes(options: NewsletterRouteOptions = {}) {
  const app = new Hono<OwnerEnvironment>();
  app.use("*", newsletterGuard());
  app.use("*", async (c, next) => {
    await next();
    c.header("cache-control", "no-store");
  });

  /** Writes a letter from 1 to 5 posts. `Idempotency-Key` makes a retry safe: the first draft comes back. */
  app.post("/", async (c) => {
    const parsed = runBody.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) {
      return c.json(
        error("invalid_input", `Send 1 to ${MAX_LETTER_POSTS} post IDs as postIds.`, "postIds"),
        400,
      );
    }
    const db = createDb(c.env.DB);
    const actor = c.get("actor");
    try {
      const ids = [...new Set(parsed.data.postIds)];
      const sources: LetterSource[] = [];
      for (const id of ids) {
        const post = await getPost(db, actor, id);
        sources.push({
          id: post.id,
          title: post.title,
          subtitle: post.subtitle,
          slug: post.slug,
          text: renderText(post.content).trim().slice(0, POST_CHARACTERS),
        });
      }
      let research: LetterResearch | undefined;
      if (parsed.data.researchPackId !== undefined) {
        const pack = await getResearchPack(db, actor, parsed.data.researchPackId);
        research = {
          packId: pack.id,
          question: pack.question,
          facts: pack.facts.slice(0, MAX_RESEARCH_FACTS).map((fact) => ({
            text: fact.text.slice(0, FACT_CHARACTERS),
            sources: fact.sources
              .map((n) => pack.sources.find((source) => source.n === n))
              .filter((source) => source !== undefined)
              .map((source) => sourceName(source)),
          })),
        };
      }
      const tone: ToneSample[] = (await recentSentLetters(db, actor, TONE_LETTERS + ids.length))
        .filter((letter) => !ids.includes(letter.id))
        .slice(0, TONE_LETTERS)
        .map((letter) => ({
          title: letter.title,
          text: renderText(letter.content).trim().slice(0, TONE_CHARACTERS),
        }));
      const run: AiRun = (model, input, extra) =>
        (c.env.AI as unknown as { run: AiRun }).run(model, input, extra);
      const outcome = await runNewsletter(
        db,
        actor,
        { model: options.model ? options.model(c.env) : workersAiProvider(run) },
        {
          sources,
          tone,
          note: parsed.data.note,
          research,
          idempotencyKey: c.req.header("idempotency-key") ?? undefined,
        },
      );
      if (!outcome.ok) {
        const refusal = REFUSALS[outcome.reason];
        return c.json(error(refusal.code, refusal.message), refusal.status);
      }
      return c.json({ draft: draftBody(outcome.draft) }, outcome.repeated ? 200 : 201);
    } catch (problem) {
      if (problem instanceof CoreError) {
        const status =
          problem.code === "invalid_input" ? 400 : problem.code === "not_found" ? 404 : 403;
        return c.json(error(problem.code, problem.message, problem.field), status);
      }
      throw problem;
    }
  });

  /** Drafts, newest first, a page at a time. */
  app.get("/", async (c) => {
    const limit = Number(c.req.query("limit") ?? "");
    try {
      const page = await listNewsletterDrafts(createDb(c.env.DB), c.get("actor"), {
        limit: Number.isFinite(limit) && limit > 0 ? limit : undefined,
        cursor: c.req.query("cursor") ?? undefined,
      });
      return c.json({ items: page.items.map(draftBody), nextCursor: page.nextCursor });
    } catch (problem) {
      if (problem instanceof CoreError) {
        return c.json(error(problem.code, problem.message, problem.field), 400);
      }
      throw problem;
    }
  });

  /** Deleted letters: the draft post is in the trash. A person only. */
  app.get("/trash", async (c) => {
    const limit = Number(c.req.query("limit") ?? "");
    try {
      const page = await listDeletedLetters(createDb(c.env.DB), c.get("actor"), {
        limit: Number.isFinite(limit) && limit > 0 ? limit : undefined,
        cursor: c.req.query("cursor") ?? undefined,
      });
      return c.json({
        items: page.items.map((item) => ({
          id: item.id,
          postId: item.postId,
          title: item.title,
          createdAt: item.createdAt.toISOString(),
          deletedAt: item.deletedAt.toISOString(),
          purgeAt: item.purgeAt.toISOString(),
        })),
        nextCursor: page.nextCursor,
      });
    } catch (problem) {
      if (problem instanceof CoreError) {
        return c.json(error(problem.code, problem.message, problem.field), 400);
      }
      throw problem;
    }
  });

  /** Brings a deleted letter back with its draft post. A person only. */
  app.post("/:id/restore", async (c) => {
    try {
      await restoreNewsletterDraft(createDb(c.env.DB), c.get("actor"), c.req.param("id"));
      return c.json({ restored: true });
    } catch (problem) {
      if (problem instanceof CoreError && problem.code === "not_found") {
        return c.json(error("not_found", problem.message), 404);
      }
      if (problem instanceof CoreError) {
        return c.json(error(problem.code, problem.message, problem.field), 403);
      }
      throw problem;
    }
  });

  /** Removes every deleted letter and its draft post now. A person only, and it cannot be undone. Answers how many it removed and whether more are left. */
  app.post("/trash/empty", async (c) => {
    try {
      const result = await emptyLetterTrash(createDb(c.env.DB), c.get("actor"));
      return c.json(result);
    } catch (problem) {
      if (problem instanceof CoreError) {
        return c.json(error(problem.code, problem.message, problem.field), 403);
      }
      throw problem;
    }
  });

  /**
   * Checks the links of a letter: the post's own links are looked up, other sites are asked. A
   * person only, and it only reads. Nothing is kept. The answer is advice and blocks nothing (D-137).
   */
  app.post("/:id/link-check", async (c) => {
    const db = createDb(c.env.DB);
    const actor = c.get("actor");
    try {
      const draft = await getNewsletterDraft(db, actor, c.req.param("id"));
      const post = await getPost(db, actor, draft.postId);
      const check = await checkLinks(db, actor, draft.postId, extractLinks(post.content), {
        origin: siteOrigin(c.env.SITE_URL),
        fetcher: options.linkFetch ?? ((input, init) => fetch(input, init)),
      });
      return c.json({
        checkedAt: check.checkedAt.toISOString(),
        total: check.total,
        truncated: check.truncated,
        links: check.links,
      });
    } catch (problem) {
      if (problem instanceof CoreError && problem.code === "not_found") {
        return c.json(error("not_found", problem.message), 404);
      }
      if (problem instanceof CoreError) {
        return c.json(error(problem.code, problem.message, problem.field), 403);
      }
      throw problem;
    }
  });

  /**
   * Checks the pictures of a letter: big files, very wide pictures, missing alt text and missing
   * files. It reads only the saved size of each picture. A person only. Nothing is kept. The answer
   * is advice and blocks nothing (D-138).
   */
  app.post("/:id/image-check", async (c) => {
    const db = createDb(c.env.DB);
    const actor = c.get("actor");
    try {
      const draft = await getNewsletterDraft(db, actor, c.req.param("id"));
      const post = await getPost(db, actor, draft.postId);
      const check = await checkImages(db, actor, draft.postId, extractImages(post.content));
      return c.json({
        checkedAt: check.checkedAt.toISOString(),
        total: check.total,
        truncated: check.truncated,
        totalBytes: check.totalBytes,
        images: check.images,
      });
    } catch (problem) {
      if (problem instanceof CoreError && problem.code === "not_found") {
        return c.json(error("not_found", problem.message), 404);
      }
      if (problem instanceof CoreError) {
        return c.json(error(problem.code, problem.message, problem.field), 403);
      }
      throw problem;
    }
  });

  /** Deletes one deleted letter and its draft post for good. A person only, and it cannot be undone. Not in the trash is 404. */
  app.post("/:id/purge", async (c) => {
    try {
      await deleteLetterForGood(createDb(c.env.DB), c.get("actor"), c.req.param("id"));
      return c.json({ removed: true });
    } catch (problem) {
      if (problem instanceof CoreError && problem.code === "not_found") {
        return c.json(error("not_found", problem.message), 404);
      }
      if (problem instanceof CoreError) {
        return c.json(error(problem.code, problem.message, problem.field), 403);
      }
      throw problem;
    }
  });

  app.get("/:id", async (c) => {
    try {
      const draft = await getNewsletterDraft(createDb(c.env.DB), c.get("actor"), c.req.param("id"));
      return c.json({ draft: draftBody(draft) });
    } catch (problem) {
      if (problem instanceof CoreError && problem.code === "not_found") {
        return c.json(error("not_found", problem.message), 404);
      }
      throw problem;
    }
  });

  /** Deletes a letter and its draft post (the post goes to the trash). A person only. */
  app.delete("/:id", async (c) => {
    try {
      await deleteNewsletterDraft(createDb(c.env.DB), c.get("actor"), c.req.param("id"));
      return c.body(null, 204);
    } catch (problem) {
      if (problem instanceof CoreError && problem.code === "not_found") {
        return c.json(error("not_found", problem.message), 404);
      }
      if (problem instanceof CoreError && problem.code === "conflict") {
        return c.json(error("conflict", problem.message), 409);
      }
      if (problem instanceof CoreError) {
        return c.json(error(problem.code, problem.message, problem.field), 403);
      }
      throw problem;
    }
  });

  return app;
}
