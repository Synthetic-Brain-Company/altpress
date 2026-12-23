import {
  type Actor,
  findImportedDraft,
  importDraft,
  type MediaStore,
  maxUploadBytes,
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
}

export interface SubstackPostResult {
  postId: string;
  /** False when an earlier import already made this draft. Nothing was fetched or changed. */
  created: boolean;
  pictures: { copied: number; failed: number; skipped: number };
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
    return { postId: earlier, created: false, pictures: { copied: 0, failed: 0, skipped: 0 } };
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
    content: mapDocImages(doc, (src) => copies.get(src) ?? null),
  });
  return {
    postId: post.id,
    created,
    pictures: {
      copied: copies.size,
      failed,
      skipped: Math.max(addresses.length - MAX_PICTURES, 0),
    },
  };
}
