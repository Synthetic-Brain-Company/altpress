import { describe, expect, it } from "vitest";
import { CsvReadError, listCsvSubscribers, MAX_CSV_BYTES } from "./csv-subscribers";

const read = (text: string) => listCsvSubscribers(new Blob([text]));

describe("listCsvSubscribers", () => {
  it("finds the email column by name, and a join day written as a date", async () => {
    const found = await read(
      "Name,Email Address,Subscribed At\nA,One@Example.com,2026-01-10\nB,two@example.org,2026-02-01T10:00:00Z\nC,three@example.net,\n",
    );
    expect(found.people).toEqual([
      { email: "one@example.com", joinedAt: "2026-01-10T00:00:00.000Z" },
      { email: "two@example.org", joinedAt: "2026-02-01T10:00:00.000Z" },
      { email: "three@example.net", joinedAt: null },
    ]);
    expect(found.invalid).toBe(0);
    expect(found.repeated).toBe(0);
  });

  it("does not guess a day that could mean two things", async () => {
    const found = await read(
      "email,created_at\na@example.com,5/1/2026\nb@example.com,not a date\n",
    );
    expect(found.people.map((p) => p.joinedAt)).toEqual([null, null]);
  });

  it("reads a file with one address on each line and no header", async () => {
    const found = await read("a@example.com\nb@example.com\n");
    expect(found.people.map((p) => p.email)).toEqual(["a@example.com", "b@example.com"]);
    expect(found.people.every((p) => p.joinedAt === null)).toBe(true);
  });

  it("counts bad rows and repeats, and skips blank lines", async () => {
    const found = await read(
      "email\na@example.com\nA@example.com\nnot an email\n\n,\nb@example.com\n" +
        `${"a".repeat(250)}@example.com\n`,
    );
    expect(found.people.map((p) => p.email)).toEqual(["a@example.com", "b@example.com"]);
    expect(found.repeated).toBe(1);
    expect(found.invalid).toBe(2);
  });

  it("reads quoted cells", async () => {
    const found = await read('email,note\n"a@example.com","one, two"\n');
    expect(found.people).toHaveLength(1);
  });

  it("does not take a header-less file with many columns", async () => {
    await expect(read("a@example.com,b@example.com\n")).rejects.toThrow(CsvReadError);
  });

  it("says plainly when there is no email column", async () => {
    await expect(read("name,city\nA,Pune\n")).rejects.toThrow(CsvReadError);
    await expect(read("")).rejects.toThrow(/email addresses/);
  });

  it("refuses a file over the limit", async () => {
    const big = { size: MAX_CSV_BYTES + 1, text: async () => "" } as unknown as Blob;
    await expect(listCsvSubscribers(big)).rejects.toThrow(/too big/);
  });
});
