import type { PostCounts } from "./posts";
import { call } from "./settings-api";

/** What the site still has of its sample content (D-151). */
export interface SampleSummary {
  posts: number;
  pages: number;
  pictures: number;
}

export interface RemovedSamples extends SampleSummary {
  categories: number;
  tags: number;
}

export const samplesApi = {
  summary: () => call<SampleSummary>("", {}, "/api/v1/samples"),
  remove: () => call<RemovedSamples>("", { method: "DELETE" }, "/api/v1/samples"),
};

function plural(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}

/** The banner sentence: "Your site has 5 sample posts and pages." */
export function bannerText(summary: SampleSummary): string {
  const total = summary.posts + summary.pages;
  return `Your site has ${total} sample ${total === 1 ? "post or page" : "posts and pages"}.`;
}

/** The question before anything is deleted. It says what goes and what stays. */
export function removeQuestion(summary: SampleSummary): string {
  const parts = [
    plural(summary.posts, "sample post", "sample posts"),
    plural(summary.pages, "sample page", "sample pages"),
    plural(summary.pictures, "picture", "pictures"),
  ].filter((part) => !part.startsWith("0 "));
  const list = parts.length > 1 ? `${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}` : parts[0];
  return `Remove all sample content? This deletes ${list}. Your own posts are not touched.`;
}

/** The banner shows only while there is something to remove. */
export function hasSamples(summary: SampleSummary | undefined): summary is SampleSummary {
  return summary !== undefined && summary.posts + summary.pages > 0;
}

/**
 * The counts for the writer's own posts. Sample posts are left out of the numbers on Home (D-151).
 * An older server that sends no sample counts leaves the numbers as they are.
 */
export function ownCounts(counts: PostCounts, samples: PostCounts | undefined): PostCounts {
  if (!samples) return counts;
  return {
    all: Math.max(counts.all - samples.all, 0),
    draft: Math.max(counts.draft - samples.draft, 0),
    scheduled: Math.max(counts.scheduled - samples.scheduled, 0),
    published: Math.max(counts.published - samples.published, 0),
  };
}
