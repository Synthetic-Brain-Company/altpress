import { call } from "./settings-api";

export interface ExportSummary {
  posts: number;
  media: number;
  mediaBytes: number;
  subscribers: number;
  /** Why the site does not fit in one zip, or null. */
  problem: string | null;
}

export const exportApi = {
  summary: (includeSamples = false) =>
    call<ExportSummary>(
      includeSamples ? "/summary?includeSamples=true" : "/summary",
      {},
      "/api/v1/exports",
    ),
};

/** The file the button downloads. The zip is built as it downloads. Owner only. */
export const EXPORT_ZIP_URL = "/api/v1/exports/site.zip";

/** Sample posts and pictures are in the zip only when the owner ticks the box (D-151). */
export function exportZipUrl(includeSamples: boolean): string {
  return includeSamples ? `${EXPORT_ZIP_URL}?includeSamples=true` : EXPORT_ZIP_URL;
}

/** Only the Owner may export. The server checks it again. */
export function canExportSite(role: unknown): boolean {
  return role === "owner";
}

/** "1 picture", "3 pictures". */
function count(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}

/** "340 KB", "12.4 MB", "1.2 GB". Plain, rounded. */
export function sizeLabel(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${Math.round((bytes / (1024 * 1024)) * 10) / 10} MB`;
  return `${Math.round((bytes / (1024 * 1024 * 1024)) * 10) / 10} GB`;
}

/** The parts of the zip, each with its format and how much of it there is. */
export function exportParts(
  summary: ExportSummary,
): { name: string; format: string; size: string }[] {
  return [
    {
      name: "Posts and pages",
      format: "Markdown and JSON",
      size: `${count(summary.posts, "post or page", "posts and pages")}, drafts and trash included`,
    },
    {
      name: "Pictures",
      format: "The original files",
      size: `${count(summary.media, "picture", "pictures")}, ${sizeLabel(summary.mediaBytes)}`,
    },
    {
      name: "Subscribers",
      format: "CSV, with email addresses",
      size: count(summary.subscribers, "subscriber", "subscribers"),
    },
    { name: "Topics", format: "JSON", size: "The kinds of email readers can choose" },
  ];
}
