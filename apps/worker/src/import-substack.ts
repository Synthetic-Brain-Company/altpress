import {
  type Actor,
  findImportedDraft,
  importDraft,
  type MediaStore,
  maxUploadBytes,
  saveImportedDate,
  saveImportedRedirect,
  uploadMedia,
} from "@altpress/core";
import type { Db } from "@altpress/db";
import { docImages, htmlToDoc, mapDocImages } from "@altpress/importers";
import { fetchPicture } from "./import-pictures";

/** Most pictures copied for one post. Each one costs a few calls, and a Worker has a call limit. */
export const MAX_PICTURES = 30;

export interface SubstackPostInput {
  sourceId: string;
  title: string;
  subtitle: string;
  slug: string;
  html: string;
  /** The date on Substack (an ISO text), or empty. Kept for the day the post is published. */
  publishedAt?: string | null;
}

export interface SubstackPostResult {
  postId: string;
  /** The old Substack address that now goes to this post once it is published, or null. */
  redirect: string | null;
  /** False when an earlier import already made this draft. Nothing was fetched or changed. */
  created: boolean;
  pictures: { copied: number; failed: number; skipped: number };
}

/** A Substack address is `/p/{slug}`. Only a plain slug is kept, so nothing odd becomes a redirect. */
const OLD_SLUG = /^[A-Za-z0-9][A-Za-z0-9._~-]{0,199}$/;

async function keepOldAddress(
  db: Db,
  actor: Actor,
  postId: string,
  slug: string,
): Promise<string | null> {
  if (!OLD_SLUG.test(slug)) return null;
  const path = `/p/${slug}`;
  return (await saveImportedRedirect(db, actor, postId, path)) ? path : null;
}

/**
 * Brings one Substack post in as a draft. The HTML is cleaned into a document, each picture is
 * copied into our storage (a picture that cannot be copied is left out, never linked from
 * Substack), and the draft is saved with the old address as its slug if that is free.
 */
export async function importSubstackPost(
  db: Db,
  store: MediaStore,
  actor: Actor,
  input: SubstackPostInput,
  fetchFn: typeof fetch = fetch,
): Promise<SubstackPostResult> {
  const sourceKey = `substack:${input.sourceId}`;
  const earlier = await findImportedDraft(db, actor, sourceKey);
  if (earlier) {
    // Posts imported before redirects existed get theirs the next time the zip is imported.
    await saveImportedDate(db, actor, earlier, input.publishedAt);
    const redirect = await keepOldAddress(db, actor, earlier, input.slug);
    return {
      postId: earlier,
      redirect,
      created: false,
      pictures: { copied: 0, failed: 0, skipped: 0 },
    };
  }

  const doc = htmlToDoc(input.html);
  const addresses = docImages(doc);
  const limit = await maxUploadBytes(db);
  const copies = new Map<string, Record<string, unknown>>();
  let failed = 0;
  for (const address of addresses.slice(0, MAX_PICTURES)) {
    const file = await fetchPicture(address, limit, fetchFn);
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

  const { post, created } = await importDraft(db, actor, {
    sourceKey,
    title: input.title.trim().slice(0, 200) || "Untitled",
    subtitle: input.subtitle.trim().slice(0, 300),
    slug: input.slug,
    originalPublishedAt: input.publishedAt,
    content: mapDocImages(doc, (src) => copies.get(src) ?? null),
  });
  return {
    postId: post.id,
    redirect: await keepOldAddress(db, actor, post.id, input.slug),
    created,
    pictures: {
      copied: copies.size,
      failed,
      skipped: Math.max(addresses.length - MAX_PICTURES, 0),
    },
  };
}
