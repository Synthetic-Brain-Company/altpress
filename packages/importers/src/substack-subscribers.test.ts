import { describe, expect, it } from "vitest";
import { listSubstackSubscribers } from "./substack-subscribers";
import { buildZip } from "./test-zip";
import { ZipReadError } from "./zip-read";

const LIST = [
  "email,active_subscription,expiry,created_at,first_payment_at",
  "Reader.One@Example.com ,false,,2026-01-10T00:00:00.000Z,",
  "reader.two@example.org,true,2027-01-01T00:00:00.000Z,2026-02-01T00:00:00.000Z,2026-02-01T00:00:00.000Z",
  "reader.one@example.com,false,,2026-03-01T00:00:00.000Z,",
  "not an email,false,,2026-01-10T00:00:00.000Z,",
  "no-dot@example,false,,,",
  "reader.three@example.net,false,,not a date,",
  ",,,,",
  `${"a".repeat(250)}@example.com,false,,,`,
  "",
].join("\n");

describe("listSubstackSubscribers", () => {
  it("reads the addresses and join days, and counts what it skips", async () => {
    const zip = await buildZip({ "posts.csv": "x", "email_list.my-notes.csv": LIST });
    const found = await listSubstackSubscribers(zip);
    expect(found).toEqual({
      people: [
        { email: "reader.one@example.com", joinedAt: "2026-01-10T00:00:00.000Z" },
        { email: "reader.two@example.org", joinedAt: "2026-02-01T00:00:00.000Z" },
        { email: "reader.three@example.net", joinedAt: null },
      ],
      invalid: 3,
      repeated: 1,
      file: "email_list.my-notes.csv",
    });
  });

  it("finds the list in a folder, in any letter case, and with no created_at column", async () => {
    const zip = await buildZip({ "export/Email_List.Notes.CSV": "email\r\na@example.com\r\n" });
    const found = await listSubstackSubscribers(zip);
    expect(found?.people).toEqual([{ email: "a@example.com", joinedAt: null }]);
  });

  it("gives null when the zip has no email list, and does not take other files for it", async () => {
    expect(await listSubstackSubscribers(await buildZip({ "posts.csv": "x" }))).toBeNull();
    expect(
      await listSubstackSubscribers(
        await buildZip({ "email_list.csv.txt": "email\na@example.com" }),
      ),
    ).toBeNull();
    expect(
      await listSubstackSubscribers(
        await buildZip({ "my_email_list.csv": "email\na@example.com" }),
      ),
    ).toBeNull();
  });

  it("refuses a list with no email column, and a list with only a header", async () => {
    await expect(
      listSubstackSubscribers(
        await buildZip({ "email_list.csv": "mail,created_at\na@b.example,x" }),
      ),
    ).rejects.toThrow(ZipReadError);
    const empty = await listSubstackSubscribers(await buildZip({ "email_list.csv": "email\n" }));
    expect(empty).toMatchObject({ people: [], invalid: 0, repeated: 0 });
  });

  it("does not take a date from the future or the past as wrong: it passes the day on and the server decides", async () => {
    const zip = await buildZip({
      "email_list.csv": "email,created_at\na@example.com,1970-01-01\n",
    });
    expect((await listSubstackSubscribers(zip))?.people[0]?.joinedAt).toBe(
      "1970-01-01T00:00:00.000Z",
    );
  });
});
