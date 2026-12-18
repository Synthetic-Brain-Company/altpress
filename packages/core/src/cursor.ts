import { CoreError } from "./errors";

// A cursor is a time and the ID of the last row on a page. It is only ever made and read here.
export function encodeCursor(at: Date, id: string): string {
  return btoa(`${at.getTime()}:${id}`).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function decodeCursor(cursor: string): { at: number; id: string } {
  try {
    const text = atob(cursor.replace(/-/g, "+").replace(/_/g, "/"));
    const match = /^(\d{1,15}):([0-9A-Za-z_]+)$/.exec(text);
    if (match) return { at: Number(match[1]), id: match[2] as string };
  } catch {
    // Falls through to the refusal below.
  }
  throw new CoreError(
    "invalid_input",
    "This page link is not valid. Start from the first page.",
    "cursor",
  );
}
