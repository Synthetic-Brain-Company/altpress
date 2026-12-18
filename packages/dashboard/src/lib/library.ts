import type { UploadedPicture } from "./images";
import { call } from "./settings-api";

/** A picture in the library: what the upload answered, plus the time it was added. */
export interface LibraryItem extends UploadedPicture {
  createdAt: string;
}

export interface LibraryPage {
  data: LibraryItem[];
  nextCursor: string | null;
}

export const LIBRARY_PAGE_SIZE = 24;

export const libraryApi = {
  list: (cursor: string | null, limit: number = LIBRARY_PAGE_SIZE) => {
    const query = new URLSearchParams({ limit: String(limit) });
    if (cursor) query.set("cursor", cursor);
    return call<LibraryPage>(`?${query}`, {}, "/api/v1/media");
  },
};

/** "800 B", "1.5 KB", "2.0 MB". */
export function sizeLabel(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/** "1600 × 900 · 1.5 KB". */
export function pictureMeta(picture: Pick<UploadedPicture, "width" | "height" | "size">): string {
  return `${picture.width} × ${picture.height} · ${sizeLabel(picture.size)}`;
}

/** Every item from every page that was loaded, in order. */
export function allItems(pages: readonly LibraryPage[] | undefined): LibraryItem[] {
  return (pages ?? []).flatMap((page) => page.data);
}
