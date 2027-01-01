import type { CategoryItem } from "./categories";
import { call } from "./settings-api";
import type { TagItem } from "./tags";

export type PostStatus = "draft" | "scheduled" | "published";
export type PostTab = "all" | PostStatus;

/** What the API says about a post in a list. The text is not in a list. */
export interface PostItem {
  id: string;
  kind: "post" | "page";
  title: string;
  subtitle: string;
  slug: string;
  status: PostStatus;
  delivery: "none" | "web" | "email" | "both";
  createdBy: "person" | "agent";
  /** A sample post or page that setup installed (D-151). The list shows a "Sample" badge. */
  isSample?: boolean;
  seoTitle: string;
  seoDescription: string;
  /** The email subject line. Empty means the title is used. */
  emailSubject: string;
  /** The email preview text. Empty means the start of the post is used. */
  emailPreview: string;
  tags: TagItem[];
  category: CategoryItem | null;
  cover: { id: string; url: string; width: number; height: number } | null;
  author: { id: string; name: string } | null;
  scheduledAt: string | null;
  publishedAt: string | null;
  /** The date an imported post had on its old site. It keeps this date when it goes live. */
  originalPublishedAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export type PostCounts = Record<PostTab, number>;

export interface PostPage {
  data: PostItem[];
  nextCursor: string | null;
  counts: PostCounts;
  /** The same counts for the sample rows only, so Home can leave them out. */
  sampleCounts?: PostCounts;
}

export const PAGE_SIZE = 10;

export const TABS: readonly { id: PostTab; label: string }[] = [
  { id: "all", label: "All" },
  { id: "draft", label: "Drafts" },
  { id: "scheduled", label: "Scheduled" },
  { id: "published", label: "Published" },
];

export const postsApi = {
  list: (options: {
    tab: PostTab;
    search: string;
    cursor: string | null;
    tag?: string;
    category?: string;
  }) => {
    const query = new URLSearchParams({ limit: String(PAGE_SIZE) });
    if (options.tab !== "all") query.set("status", options.tab);
    if (options.search.trim() !== "") query.set("q", options.search.trim());
    if (options.tag) query.set("tag", options.tag);
    if (options.category) query.set("category", options.category);
    if (options.cursor) query.set("cursor", options.cursor);
    return call<PostPage>(`?${query}`, {}, "/api/v1/posts");
  },
  // The body is an empty JSON object: the API needs a JSON body on every write.
  publish: (id: string) =>
    call<PostItem>(`/${id}/publish`, { method: "POST", body: "{}" }, "/api/v1/posts"),
  remove: (id: string) => call<undefined>(`/${id}`, { method: "DELETE" }, "/api/v1/posts"),
  /** Sets the time the post goes live. `at` is an ISO 8601 time. The answer is the post, now `scheduled`. */
  schedule: (id: string, at: string) =>
    call<PostItem>(
      `/${id}/publish`,
      { method: "POST", body: JSON.stringify({ scheduledAt: at }) },
      "/api/v1/posts",
    ),
  /** Cancels the schedule. The post goes back to a draft. */
  unschedule: (id: string) =>
    call<PostItem>(`/${id}/unschedule`, { method: "POST", body: "{}" }, "/api/v1/posts"),
  unpublish: (id: string) =>
    call<PostItem>(`/${id}/unpublish`, { method: "POST", body: "{}" }, "/api/v1/posts"),
};

/** What Delete asks before it goes ahead. A live post gets a stronger warning. */
export function deleteWarning(post: Pick<PostItem, "status" | "title">): string {
  return post.status === "published"
    ? `Delete "${post.title}"? It leaves your site at once.`
    : `Delete "${post.title}"?`;
}

/** The one button a row may show. A draft can go live. A live post can come down. */
export function rowAction(
  post: Pick<PostItem, "status">,
): { id: "publish" | "unpublish"; label: string; confirm: string } | null {
  if (post.status === "draft") {
    return { id: "publish", label: "Publish", confirm: "Publish now" };
  }
  if (post.status === "published") {
    return { id: "unpublish", label: "Take down", confirm: "Take down now" };
  }
  return null;
}

/** The public address of a live post. Every other post is not on the site yet, so it has none. */
export function viewAddress(post: Pick<PostItem, "status" | "slug">): string | null {
  return post.status === "published" ? `/${post.slug}` : null;
}

export interface StatusView {
  label: string;
  tone: "draft" | "agent" | "scheduled" | "published";
}

/** A draft that an agent made says "Agent draft". Everything else uses its own word. */
export function statusView(post: Pick<PostItem, "status" | "createdBy">): StatusView {
  if (post.status === "draft") {
    return post.createdBy === "agent"
      ? { label: "Agent draft", tone: "agent" }
      : { label: "Draft", tone: "draft" };
  }
  return post.status === "scheduled"
    ? { label: "Scheduled", tone: "scheduled" }
    : { label: "Published", tone: "published" };
}

const DELIVERY_LABELS = {
  none: "Not set",
  web: "Web only",
  email: "Email",
  both: "Web and email",
} as const;

export function deliveryLabel(delivery: PostItem["delivery"]): string {
  return DELIVERY_LABELS[delivery];
}

/** The old date of an imported post, like `Fri, 1 Mar 2019`. Empty when the post has none. */
export function originalDateLabel(value: string | null | undefined): string {
  const date = value ? new Date(value) : null;
  if (!date || Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(date);
}

function day(date: Date, now: Date, timeZone?: string): string {
  const parts = new Intl.DateTimeFormat("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
    timeZone,
  }).format(date);
  const year = (value: Date) =>
    new Intl.DateTimeFormat("en-GB", { year: "numeric", timeZone }).format(value);
  return year(date) === year(now) ? parts : `${parts} ${year(date)}`;
}

function time(date: Date, timeZone?: string): string {
  return new Intl.DateTimeFormat("en-US", {
    hour: "numeric",
    minute: "2-digit",
    timeZone,
  }).format(date);
}

/** The Date column: "Edited 8 min ago" for a draft, the send time for a scheduled post, the day for a live one. */
export function dateLabel(
  post: Pick<PostItem, "status" | "scheduledAt" | "publishedAt" | "updatedAt">,
  now: Date = new Date(),
  timeZone?: string,
): string {
  if (post.status === "scheduled" && post.scheduledAt) {
    const at = new Date(post.scheduledAt);
    return `${day(at, now, timeZone)}, ${time(at, timeZone)}`;
  }
  if (post.status === "published" && post.publishedAt) {
    return day(new Date(post.publishedAt), now, timeZone);
  }
  const edited = new Date(post.updatedAt);
  const minutes = Math.floor((now.getTime() - edited.getTime()) / 60_000);
  if (minutes < 1) return "Edited just now";
  if (minutes < 60) return `Edited ${minutes} min ago`;
  if (minutes < 24 * 60) return `Edited ${Math.floor(minutes / 60)} h ago`;
  return `Edited ${day(edited, now, timeZone)}`;
}

/** "1 to 10 of 48". `start` is how many posts came before this page. A search has no known total. */
export function rangeLabel(start: number, shown: number, total: number | null): string {
  if (shown === 0 || total === 0) return "0 of 0";
  return total === null
    ? `${start + 1} to ${start + shown}`
    : `${start + 1} to ${start + shown} of ${total}`;
}
