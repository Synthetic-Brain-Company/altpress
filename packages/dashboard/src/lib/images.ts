import { call } from "./settings-api";

/** What the API says about a saved picture. */
export interface UploadedPicture {
  id: string;
  /** The address to put in the post, such as `/media/med_…`. */
  url: string;
  filename: string;
  contentType: string;
  size: number;
  width: number;
  height: number;
}

/** The picture types the server accepts. It checks the bytes again, so this is only a friendly early check. */
export const PICTURE_TYPES = ["image/jpeg", "image/png", "image/gif", "image/webp"] as const;
export const PICTURE_ACCEPT = PICTURE_TYPES.join(",");

export const pictureApi = {
  upload: (file: File) => {
    const form = new FormData();
    form.append("file", file, file.name);
    return call<UploadedPicture>("", { method: "POST", body: form }, "/api/v1/media");
  },
};

/** Only the files that are pictures of an allowed type, in the order they came. */
export function pictureFiles(files: Iterable<File> | ArrayLike<File> | null | undefined): File[] {
  if (!files) return [];
  return Array.from(files as ArrayLike<File>).filter((file) =>
    (PICTURE_TYPES as readonly string[]).includes(file.type),
  );
}

/** The Tiptap block for a saved picture. The description starts empty: the writer adds it. */
export function pictureNode(picture: Pick<UploadedPicture, "url" | "width" | "height">, alt = "") {
  return {
    type: "image",
    attrs: { src: picture.url, alt, width: picture.width, height: picture.height },
  };
}

/** The line shown while pictures upload: "Adding a picture…" or "Adding 3 pictures…". */
export function uploadingLabel(count: number): string {
  return count === 1 ? "Adding a picture…" : `Adding ${count} pictures…`;
}

/** Said when a file was dropped or pasted but is not a picture we take. */
export const NOT_A_PICTURE =
  "That file is not a picture AltPress can use. Use a JPEG, PNG, GIF or WebP picture.";
