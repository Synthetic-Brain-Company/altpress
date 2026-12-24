import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiProblem } from "./settings-api";
import {
  csvPeopleApi,
  importPeople,
  PEOPLE_PER_CALL,
  type PeopleResult,
  peopleApi,
  peopleSummary,
  STOP_AFTER_CALL_FAILURES,
} from "./substack-subscribers";

afterEach(() => vi.unstubAllGlobals());

const people = (n: number) =>
  Array.from({ length: n }, (_, i) => ({ email: `p${i}@example.com`, joinedAt: null }));
const ok = (added: number, already = 0, invalid = 0): PeopleResult => ({ added, already, invalid });

describe("importPeople", () => {
  it("sends the people in parts of 100, in order, and adds up the answers", async () => {
    const parts: string[][] = [];
    const progress: number[] = [];
    const result = await importPeople(
      people(250),
      async (part) => {
        parts.push(part.map((p) => p.email));
        return ok(part.length - 1, 1);
      },
      (done) => progress.push(done),
    );
    expect(PEOPLE_PER_CALL).toBe(100);
    expect(parts.map((part) => part.length)).toEqual([100, 100, 50]);
    expect(parts[0]?.[0]).toBe("p0@example.com");
    expect(parts[2]?.[49]).toBe("p249@example.com");
    expect(progress).toEqual([100, 200, 250]);
    expect(result).toEqual({
      added: 247,
      already: 3,
      invalid: 0,
      failed: 0,
      message: null,
      stopped: "none",
    });
  });

  it("does nothing for an empty list", async () => {
    let calls = 0;
    const result = await importPeople(
      [],
      async () => {
        calls += 1;
        return ok(0);
      },
      () => {},
    );
    expect(calls).toBe(0);
    expect(result.added).toBe(0);
  });

  it("tries a part once more after a network error, and not after an answer from the server", async () => {
    let calls = 0;
    const retried = await importPeople(
      people(1),
      async () => {
        calls += 1;
        if (calls === 1) throw new ApiProblem("network_error", "offline", null);
        return ok(1);
      },
      () => {},
    );
    expect(calls).toBe(2);
    expect(retried.added).toBe(1);

    let serverCalls = 0;
    const refused = await importPeople(
      people(1),
      async () => {
        serverCalls += 1;
        throw new ApiProblem("not_allowed", "Only the owner can import posts.", null);
      },
      () => {},
    );
    expect(serverCalls).toBe(1);
    expect(refused).toMatchObject({
      added: 0,
      failed: 1,
      message: "Only the owner can import posts.",
    });
  });

  it("stops after several parts fail in a row, and a good part resets the count", async () => {
    let calls = 0;
    const stopped = await importPeople(
      people(1000),
      async () => {
        calls += 1;
        throw new ApiProblem("internal_error", "no", null);
      },
      () => {},
    );
    expect(stopped.stopped).toBe("failures");
    expect(calls).toBe(STOP_AFTER_CALL_FAILURES);
    expect(stopped.failed).toBe(STOP_AFTER_CALL_FAILURES * 100);

    let n = 0;
    const mixed = await importPeople(
      people(800),
      async (part) => {
        n += 1;
        if (n % 3 !== 0) throw new ApiProblem("internal_error", "no", null);
        return ok(part.length);
      },
      () => {},
    );
    expect(mixed.stopped).toBe("none");
    expect(mixed).toMatchObject({ added: 200, failed: 600 });
    const odd = await importPeople(
      people(1),
      async () => {
        throw new Error("odd");
      },
      () => {},
    );
    expect(odd.message).toBe("This part could not be sent. Try again.");
  });

  it("stops when asked, before the next part", async () => {
    const control = new AbortController();
    const result = await importPeople(
      people(500),
      async (part) => ok(part.length),
      (done) => {
        if (done === 200) control.abort();
      },
      control.signal,
    );
    expect(result.stopped).toBe("cancelled");
    expect(result.added).toBe(200);
  });
});

describe("peopleApi", () => {
  it("posts the people to the import route", async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ data: ok(1) })));
    vi.stubGlobal("fetch", fetchMock);
    const answer = await peopleApi.send(people(1));
    expect(answer).toEqual(ok(1));
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("/api/v1/imports/substack/subscribers");
    expect(init.method).toBe("POST");
    expect(JSON.parse(String(init.body))).toEqual({ people: people(1) });
  });
});

describe("peopleSummary", () => {
  it("says what happened in one sentence", () => {
    const base = {
      added: 0,
      already: 0,
      invalid: 0,
      failed: 0,
      message: null,
      stopped: "none",
    } as const;
    expect(peopleSummary({ ...base, added: 1 })).toBe("1 person added as waiting to confirm.");
    expect(peopleSummary({ ...base, added: 1204, already: 14, invalid: 1, failed: 2 })).toBe(
      "1,204 people added as waiting to confirm, 14 already on your list, 1 address skipped, 2 people not sent.",
    );
  });
});

describe("csvPeopleApi", () => {
  it("sends to the CSV address", async () => {
    const seen: string[] = [];
    vi.stubGlobal("fetch", async (url: string) => {
      seen.push(String(url));
      return new Response(JSON.stringify({ data: ok(1) }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    });
    expect(await csvPeopleApi.send([{ email: "a@example.com", joinedAt: null }])).toEqual(ok(1));
    expect(seen).toEqual(["/api/v1/imports/subscribers"]);
  });
});
