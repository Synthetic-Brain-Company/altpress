import {
  and,
  categories,
  type Db,
  eq,
  inArray,
  isNull,
  media,
  newsletterDrafts,
  posts,
  postTags,
  settings,
  sql,
  tags,
  user,
} from "@altpress/db";
import { generateId } from "@altpress/ids";
import { activityInsert } from "./activity";
import { contentVersionBump } from "./content-version";
import { CoreError } from "./errors";
import { type MediaStore, mediaKey, uploadMedia } from "./media";
import { type Actor, decide } from "./permissions";
import { CATEGORIES, SAMPLE_ITEMS, TAGS, WALK_PICTURES } from "./sample-content";
import { SAMPLE_PICTURES_BASE64 } from "./sample-pictures";
import { healSearch, keepSearchFresh } from "./search";

/**
 * The setting that asks for sample content (D-151). Setup saves it on a new site. The app installs
 * the samples the first time it runs, then deletes it. The update command never saves it, so an
 * existing site never gets samples. A setting name with letters and dots only, so `setSetting` can
 * never be used to add it by hand (it would do no harm: it is checked again against the posts).
 */
export const SAMPLES_PENDING_KEY = "samples.pending";

const DAY_MS = 86_400_000;

/** The address part of a category or tag name. The sample names are plain words, so lower case is enough. */
const slugOf = (name: string) => name.toLowerCase();

/** `inArray` with nothing to match would be an error, and no ID is an empty text. */
const idsOrNone = (list: string[]) => (list.length > 0 ? list : [""]);

export type InstallResult = "installed" | "skipped" | "waiting";

function bytesOf(base64: string): Uint8Array {
  const text = atob(base64);
  return Uint8Array.from(text, (char) => char.charCodeAt(0));
}

/** When a sample was "published": some days back, at some hour, and never in the future. */
function publishedAt(now: Date, daysAgo: number, hour: number, index: number): Date {
  const day = new Date(now.getTime() - daysAgo * DAY_MS);
  day.setUTCHours(hour, 7 + index * 11, 0, 0);
  return day.getTime() >= now.getTime() ? new Date(now.getTime() - 60 * 60_000) : day;
}

/**
 * Puts the sample posts, the sample page and the four pictures on a brand new site, once (D-151).
 * It does nothing unless the setup flag is there, and it uses the flag up first, so two requests at
 * once cannot both install. The site must have no posts at all (not even in the trash). The first
 * owner is the creator. The samples have no author, so no real person's name is on made-up text.
 *
 * Returns `waiting` when the flag is there but the owner account is not made yet (nothing is
 * changed), `skipped` when there is nothing to do, and `installed` after a full install. If the
 * install fails half way, what it made is removed and the flag is put back, so the next run tries
 * again from a clean site.
 */
export async function installSamples(
  db: Db,
  store: MediaStore,
  now: Date = new Date(),
): Promise<InstallResult> {
  const [asked] = await db
    .select({ key: settings.key })
    .from(settings)
    .where(eq(settings.key, SAMPLES_PENDING_KEY));
  if (!asked) return "skipped";
  const [owner] = await db
    .select({ id: user.id })
    .from(user)
    .where(eq(user.role, "owner"))
    .orderBy(user.createdAt)
    .limit(1);
  if (!owner) return "waiting";

  // The flag is used up by whoever deletes it. The other caller gets nothing back and stops.
  const claimed = await db
    .delete(settings)
    .where(eq(settings.key, SAMPLES_PENDING_KEY))
    .returning({ key: settings.key });
  if (claimed.length === 0) return "skipped";

  const [existing] = await db.select({ id: posts.id }).from(posts).limit(1);
  if (existing) return "skipped";

  const actor: Actor = { type: "user", id: owner.id, role: "owner" };
  const pictureIds: string[] = [];
  try {
    for (const [index, base64] of SAMPLE_PICTURES_BASE64.entries()) {
      const picture = await uploadMedia(db, store, actor, {
        bytes: bytesOf(base64),
        filename: WALK_PICTURES[index]?.filename ?? `sample-${index + 1}.png`,
      });
      pictureIds.push(picture.id);
    }
    await db.update(media).set({ isSample: true }).where(inArray(media.id, pictureIds));

    const categoryIds = new Map<string, string>(
      CATEGORIES.map((name) => [name, generateId("cat")]),
    );
    const tagIds = new Map<string, string>(TAGS.map((name) => [name, generateId("tag")]));
    const rows = SAMPLE_ITEMS.map((item, index) => {
      const at = publishedAt(now, item.daysAgo, item.hour, index);
      return {
        item,
        row: {
          id: generateId("pst"),
          kind: item.kind,
          title: item.title,
          subtitle: item.subtitle,
          slug: item.slug,
          content: JSON.stringify(item.content(pictureIds)),
          status: "published" as const,
          delivery: "web" as const,
          createdByType: "user" as const,
          createdById: owner.id,
          publishedAt: at,
          createdAt: at,
          updatedAt: at,
          categoryId: item.category ? (categoryIds.get(item.category) ?? null) : null,
          coverMediaId: item.cover === null ? null : (pictureIds[item.cover] ?? null),
          isSample: true,
        },
      };
    });
    await db.batch([
      activityInsert(
        db,
        { type: "system" },
        {
          action: "samples.installed",
          targetType: "site",
          details: {
            posts: SAMPLE_ITEMS.filter((item) => item.kind === "post").length,
            pages: SAMPLE_ITEMS.filter((item) => item.kind === "page").length,
            pictures: pictureIds.length,
          },
        },
      ),
      contentVersionBump(db),
      ...[...categoryIds].map(([name, id]) =>
        db.insert(categories).values({ id, name, slug: slugOf(name) }),
      ),
      ...[...tagIds].map(([name, id]) => db.insert(tags).values({ id, name, slug: slugOf(name) })),
      ...rows.map(({ row }) => db.insert(posts).values(row)),
      ...rows.flatMap(({ item, row }) =>
        item.tags.map((name, position) =>
          db.insert(postTags).values({ postId: row.id, tagId: tagIds.get(name) ?? "", position }),
        ),
      ),
    ]);
    for (const { row } of rows) await keepSearchFresh(db, row.id);
    return "installed";
  } catch (caught) {
    // Back to a clean site, with the flag, so the next run starts over.
    await undoInstall(db, store, pictureIds).catch(() => {
      console.error("The sample content could not be cleaned up after a failed install.");
    });
    await db
      .insert(settings)
      .values({ key: SAMPLES_PENDING_KEY, value: "true" })
      .onConflictDoNothing();
    throw caught;
  }
}

async function undoInstall(db: Db, store: MediaStore, pictureIds: string[]): Promise<void> {
  await db.delete(posts).where(eq(posts.isSample, true));
  await db.delete(media).where(inArray(media.id, idsOrNone(pictureIds)));
  await db.delete(categories).where(inArray(categories.slug, CATEGORIES.map(slugOf)));
  await db.delete(tags).where(inArray(tags.slug, TAGS.map(slugOf)));
  for (const id of pictureIds) await store.delete(mediaKey(id));
}

/** The people who may see the sample banner and remove the samples: Owner and Editor, never a key. */
function assertPerson(actor: Actor): void {
  if (actor.type !== "user" || decide(actor, "posts.edit_any") !== "allow") {
    throw new CoreError("not_allowed", "You do not have permission to do this.");
  }
}

export interface SampleSummary {
  /** Sample posts that are not in the trash. */
  posts: number;
  /** Sample pages that are not in the trash. */
  pages: number;
  pictures: number;
}

/** What the banner says: how many sample posts, pages and pictures the site still has. */
export async function sampleSummary(db: Db, actor: Actor): Promise<SampleSummary> {
  assertPerson(actor);
  const [byKind, [pictureRow]] = await db.batch([
    db
      .select({ kind: posts.kind, total: sql<number>`count(*)` })
      .from(posts)
      .where(and(eq(posts.isSample, true), isNull(posts.deletedAt)))
      .groupBy(posts.kind),
    db.select({ total: sql<number>`count(*)` }).from(media).where(eq(media.isSample, true)),
  ]);
  const count = (kind: "post" | "page") =>
    Number(byKind.find((row) => row.kind === kind)?.total ?? 0);
  return { posts: count("post"), pages: count("page"), pictures: Number(pictureRow?.total ?? 0) };
}

export interface RemovedSamples extends SampleSummary {
  categories: number;
  tags: number;
}

/**
 * Removes everything that is marked as a sample (D-151): the posts and the page (the ones in the
 * trash too), their four pictures in the database and in R2, and the categories and tags that the
 * samples used and that no other post uses now. Posts the writer made are never touched, and a
 * category or tag the samples did not use is never touched. An Owner or an Editor, never a key, an
 * agent or the system. It is written to the activity log with the person's name and the counts.
 * Safe to press twice: the second time there is nothing left.
 */
export async function removeSamples(
  db: Db,
  store: MediaStore,
  actor: Actor,
): Promise<RemovedSamples> {
  assertPerson(actor);
  const [postRows, pictureRows] = await db.batch([
    db
      .select({ id: posts.id, kind: posts.kind, categoryId: posts.categoryId })
      .from(posts)
      .where(eq(posts.isSample, true)),
    db.select({ id: media.id }).from(media).where(eq(media.isSample, true)),
  ]);
  const postIds = postRows.map((row) => row.id);
  const pictureIds = pictureRows.map((row) => row.id);
  const categoryIds = [
    ...new Set(postRows.flatMap((row) => (row.categoryId ? [row.categoryId] : []))),
  ];
  const tagRows =
    postIds.length === 0
      ? []
      : await db
          .select({ tagId: postTags.tagId })
          .from(postTags)
          .where(inArray(postTags.postId, postIds));
  const tagIds = [...new Set(tagRows.map((row) => row.tagId))];

  const summary: SampleSummary = {
    posts: postRows.filter((row) => row.kind === "post").length,
    pages: postRows.filter((row) => row.kind === "page").length,
    pictures: pictureIds.length,
  };
  if (postIds.length === 0 && pictureIds.length === 0) {
    return { ...summary, categories: 0, tags: 0 };
  }

  const results = await db.batch([
    db.delete(newsletterDrafts).where(inArray(newsletterDrafts.postId, idsOrNone(postIds))),
    db.delete(posts).where(eq(posts.isSample, true)),
    db.delete(media).where(eq(media.isSample, true)),
    db
      .delete(categories)
      .where(
        and(
          inArray(categories.id, idsOrNone(categoryIds)),
          sql`not exists (select 1 from ${posts} where ${posts.categoryId} = ${categories.id})`,
        ),
      )
      .returning({ id: categories.id }),
    db
      .delete(tags)
      .where(
        and(
          inArray(tags.id, idsOrNone(tagIds)),
          sql`not exists (select 1 from ${postTags} where ${postTags.tagId} = ${tags.id})`,
        ),
      )
      .returning({ id: tags.id }),
    activityInsert(db, actor, {
      action: "samples.removed",
      targetType: "site",
      details: { ...summary },
    }),
    contentVersionBump(db),
  ]);
  const [, , , removedCategories, removedTags] = results;
  // The search rows of the removed posts. A failure is repaired by the next clock run.
  await healSearch(db).catch(() => {
    console.error("The search index could not be cleaned after removing the samples.");
  });
  // The pictures' bytes. A failed delete leaves a file nobody links to, so it is logged and skipped.
  for (const id of pictureIds) {
    await store.delete(mediaKey(id)).catch(() => {
      console.error("A sample picture could not be removed from storage.");
    });
  }
  return {
    ...summary,
    categories: removedCategories.length,
    tags: removedTags.length,
  };
}
