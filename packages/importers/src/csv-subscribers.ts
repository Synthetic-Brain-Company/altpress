import { parseCsv } from "./csv";
import type { SubstackPerson, SubstackSubscribers } from "./substack-subscribers";

/**
 * A plain CSV file of subscribers, from any tool (Ghost, Beehiiv, Mailchimp, a spreadsheet). The
 * first row must name the columns. The email column is found by its name, and a join day is read
 * only when it is written like `2026-01-31` (a day like `5/1/2026` could mean two things, so it is
 * left out instead of guessed). Nothing else in the file is read.
 */

export class CsvReadError extends Error {}

/** More than any real list: a bigger file is refused. */
export const MAX_CSV_BYTES = 32 * 1024 * 1024;

const EMAIL_NAMES = new Set([
  "email",
  "e_mail",
  "email_address",
  "emailaddress",
  "subscriber_email",
  "emails",
]);
const DATE_NAMES = new Set([
  "created_at",
  "created",
  "date_created",
  "joined",
  "joined_at",
  "subscribed_at",
  "subscribed",
  "signup_date",
  "optin_time",
  "date",
]);
const EMAIL_FORMAT = /^[^\s@]+@[^\s@.]+(\.[^\s@.]+)+$/;
const MAX_EMAIL_LENGTH = 254;
// biome-ignore lint/suspicious/noControlCharactersInRegex: this is the check for them.
const CONTROL_CHARACTERS = /[\u0000-\u001f\u007f]/;
const ISO_DAY =
  /^\d{4}-\d{2}-\d{2}(?:[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?)?$/;

const columnName = (cell: string) =>
  cell
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, "_");

function dayOf(value: string): string | null {
  const text = value.trim();
  if (!ISO_DAY.test(text)) return null;
  const time = new Date(text.includes("T") || !text.includes(" ") ? text : text.replace(" ", "T"));
  return Number.isNaN(time.getTime()) ? null : time.toISOString();
}

/** Reads the file in the browser. Gives the people and counts, or throws a plain message. */
export async function listCsvSubscribers(file: Blob): Promise<SubstackSubscribers> {
  if (file.size > MAX_CSV_BYTES)
    throw new CsvReadError("This file is too big. The limit is 32 MB.");
  const rows = parseCsv(await file.text());
  const first = rows[0] ?? [];
  const header = first.map(columnName);

  let email = header.findIndex((name) => EMAIL_NAMES.has(name));
  let body = rows.slice(1);
  const created = header.findIndex((name) => DATE_NAMES.has(name));
  if (email < 0) {
    // A file with no header row, one address on each line.
    if (first.length === 1 && EMAIL_FORMAT.test((first[0] ?? "").trim())) {
      email = 0;
      body = rows;
    } else {
      throw new CsvReadError(
        "We could not find a column with email addresses. The first row must name it, like email, and the file must use commas.",
      );
    }
  }

  const people: SubstackPerson[] = [];
  const seen = new Set<string>();
  let invalid = 0;
  let repeated = 0;
  for (const row of body) {
    if (row.every((cell) => cell.trim() === "")) continue;
    const address = (row[email] ?? "").trim().toLowerCase();
    if (
      address.length > MAX_EMAIL_LENGTH ||
      CONTROL_CHARACTERS.test(address) ||
      !EMAIL_FORMAT.test(address)
    ) {
      invalid += 1;
    } else if (seen.has(address)) {
      repeated += 1;
    } else {
      seen.add(address);
      people.push({ email: address, joinedAt: created < 0 ? null : dayOf(row[created] ?? "") });
    }
  }
  return { people, invalid, repeated, file: "" };
}
