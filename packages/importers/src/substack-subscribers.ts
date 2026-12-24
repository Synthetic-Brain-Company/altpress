import { parseCsv } from "./csv";
import { listZip, readZipText, ZipReadError } from "./zip-read";

/**
 * The email list in Substack's export zip: `email_list.{name}.csv`, one row for each person, with
 * `email`, `created_at` and the paid columns. Only the address and the day they joined are read.
 * Who paid is not kept: paid billing stays with Substack.
 */

export interface SubstackPerson {
  /** Lower case, trimmed. */
  email: string;
  /** The day they joined on Substack as an ISO text, or null. */
  joinedAt: string | null;
}

export interface SubstackSubscribers {
  people: SubstackPerson[];
  /** Rows that are not an email address. */
  invalid: number;
  /** Rows that repeat an address that is already in the list. */
  repeated: number;
  /** The name of the file in the zip. */
  file: string;
}

/** More than the list of any writer who has used Substack: a bigger file is refused. */
const MAX_LIST_BYTES = 32 * 1024 * 1024;
const EMAIL_FORMAT = /^[^\s@]+@[^\s@.]+(\.[^\s@.]+)+$/;
const MAX_EMAIL_LENGTH = 254;
// biome-ignore lint/suspicious/noControlCharactersInRegex: this is the check for them.
const CONTROL_CHARACTERS = /[\u0000-\u001f\u007f]/;

function dateOf(value: string): string | null {
  if (value.trim() === "") return null;
  const time = new Date(value);
  return Number.isNaN(time.getTime()) ? null : time.toISOString();
}

/**
 * Reads the email list from the zip, or gives null when the zip has none. The server checks every
 * address again: this only keeps the list tidy and lets the writer see the counts first.
 */
export async function listSubstackSubscribers(file: Blob): Promise<SubstackSubscribers | null> {
  const entries = await listZip(file);
  const csv = entries.find((entry) =>
    /^email_list.*\.csv$/i.test(entry.name.split("/").pop() ?? ""),
  );
  if (!csv) return null;
  const rows = parseCsv(await readZipText(file, csv, MAX_LIST_BYTES));
  const header = rows[0]?.map((name) => name.trim().toLowerCase()) ?? [];
  const email = header.indexOf("email");
  if (email < 0) {
    throw new ZipReadError("The email list in this zip has no email column.");
  }
  const created = header.indexOf("created_at");

  const people: SubstackPerson[] = [];
  const seen = new Set<string>();
  let invalid = 0;
  let repeated = 0;
  for (const row of rows.slice(1)) {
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
      people.push({ email: address, joinedAt: created < 0 ? null : dateOf(row[created] ?? "") });
    }
  }
  return { people, invalid, repeated, file: csv.name };
}
