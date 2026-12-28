import {
  type Actor,
  checkedTagName,
  createCategory,
  findImportedDraft,
  importDraft,
  type MediaStore,
  maxUploadBytes,
  normalizeOldPath,
  saveImportedDate,
  saveImportedRedirect,
  uploadMedia,
} from "@altpress/core";
import type { Db } from "@altpress/db";
import { docImages, htmlToDoc, mapDocImages } from "@altpress/importers";
import { fetchPicture, sitePictureSource } from "./import-pictures";
import { MAX_PICTURES } from "./import-substack";

export interface WordpressPostInput {
  /** The old site's address, from the export file. Pictures are copied only from this host. */
  siteUrl: string;
  sourceId: string;
  /** `page` for a WordPress page. It comes in as a draft page, without tags or a category. */
  type?: "post" | "page";
  title: string;
  slug: string;
  /** The old address of the post, like `/2020/05/my-post/`, or an empty text. */
  path: string;
  tags: string[];
  category: string | null;
  html: string;
  /** The date on WordPress (an ISO text), or empty. Kept for the day the post is published. */
  publishedAt?: string | null;
}

export interface WordpressPostResult {
  postId: string;
  /** The old address that goes to this post once it is published, or null. */
  redirect: string | null;
  created: boolean;
  pictures: { copied: number; failed: number; skipped: number };
}

/** The old address is kept only when it is a plain path, and only when it is not the new address. */
async function keepOldAddress(
  db: Db,
  actor: Actor,
  postId: string,
  slug: string,
  path: string,
): Promise<string | null> {
  const kept = normalizeOldPath(path);
  if (!kept || kept === `/${slug}`) return null;
  return (await saveImportedRedirect(db, actor, postId, kept)) ? kept : null;
}

/** At most 5 tags, and a name that is not a tag is left out instead of stopping the post. */
function usableTags(names: string[]): string[] {
  const kept: string[] = [];
  for (const name of names) {
    try {
      checkedTagName(name);
    } catch {
      continue;
    }
    kept.push(name);
    if (kept.length === 5) break;
  }
  return kept;
}

/**
 * Brings one WordPress post in as a draft, the same way as a Substack post: the HTML is cleaned
 * into a document, each picture from the old site is copied into our storage, and a picture that
 * cannot be copied is left out. The category is made if it is new. The old address is kept as a
 * redirect (D-098). Whatever the post's status was on WordPress, it comes in as a draft (D-099).
 */
export async function importWordpressPost(
  db: Db,
  store: MediaStore,
  actor: Actor,
  input: WordpressPostInput,
  fetchFn: typeof fetch = fetch,
): Promise<WordpressPostResult> {
  const source = sitePictureSource(input.siteUrl);
  if (!source) throw new Error("The site address is not usable.");
  const host = new URL(input.siteUrl).hostname.toLowerCase().replace(/^www\./, "");
  const sourceKey = `wordpress:${host}:${input.sourceId}`;
  const none = { copied: 0, failed: 0, skipped: 0 };

  const earlier = await findImportedDraft(db, actor, sourceKey);
  if (earlier) {
    await saveImportedDate(db, actor, earlier, input.publishedAt);
    const redirect = await keepOldAddress(db, actor, earlier, input.slug, input.path);
    return { postId: earlier, redirect, created: false, pictures: none };
  }

  const doc = htmlToDoc(input.html);
  const addresses = docImages(doc);
  const limit = await maxUploadBytes(db);
  const copies = new Map<string, Record<string, unknown>>();
  let failed = 0;
  for (const address of addresses.slice(0, MAX_PICTURES)) {
    const file = await fetchPicture(address, limit, fetchFn, source);
    if (!file) {
      failed += 1;
      continue;
    }
    try {
      const saved = await uploadMedia(db, store, actor, file);
      copies.set(address, { src: saved.url, width: saved.width, height: saved.height });
    } catch {
      failed += 1;
    }
  }

  // A page has no tags or category, whatever the caller sent.
  const isPage = input.type === "page";
  let categoryId: string | null = null;
  if (input.category && !isPage) {
    try {
      categoryId = (await createCategory(db, actor, input.category)).category.id;
    } catch {
      // A name that is not a category is left out. The post still comes in.
    }
  }
  const { post, created } = await importDraft(db, actor, {
    sourceKey,
    kind: isPage ? "page" : "post",
    title: input.title.trim().slice(0, 200) || "Untitled",
    slug: input.slug,
    originalPublishedAt: input.publishedAt,
    content: mapDocImages(doc, (src) => copies.get(src) ?? null),
    tags: isPage ? [] : usableTags(input.tags),
    categoryId,
  });
  return {
    postId: post.id,
    redirect: await keepOldAddress(db, actor, post.id, post.slug, input.path),
    created,
    pictures: {
      copied: copies.size,
      failed,
      skipped: Math.max(addresses.length - MAX_PICTURES, 0),
    },
  };
}
