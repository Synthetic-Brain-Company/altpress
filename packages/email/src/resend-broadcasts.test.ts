import { describe, expect, it } from "vitest";
import { createResendBroadcasts, EmailError } from "./index";

type Call = { url: string; init: RequestInit };

function fakeFetch(respond: (call: Call, index: number) => Response) {
  const calls: Call[] = [];
  const fetchFn = async (input: string | URL | Request, init?: RequestInit) => {
    const call = { url: String(input), init: init ?? {} };
    calls.push(call);
    return respond(call, calls.length - 1);
  };
  return { calls, fetchFn: fetchFn as typeof fetch };
}

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const input = {
  segmentId: "seg_1",
  from: '"Small Print" <hello@news.example.test>',
  subject: "A subject",
  html: "<p>Hi</p>",
  text: "Hi",
  name: "Issue iss_1",
};

describe("createBroadcast", () => {
  it("makes a draft in the segment, sends nothing, and gives back the ID", async () => {
    const { calls, fetchFn } = fakeFetch(() => json({ object: "broadcast", id: "49a3999c-0ce1" }));
    const id = await createResendBroadcasts({
      apiKey: "re_secretkey",
      fetch: fetchFn,
    }).createBroadcast(input);
    expect(id).toBe("49a3999c-0ce1");
    expect(calls).toHaveLength(1);
    expect(calls[0]?.url).toBe("https://api.resend.com/broadcasts");
    expect(calls[0]?.init.method).toBe("POST");
    const headers = (calls[0]?.init.headers ?? {}) as Record<string, string>;
    expect(headers.authorization).toBe("Bearer re_secretkey");
    const body = JSON.parse(String(calls[0]?.init.body)) as Record<string, unknown>;
    expect(body).toEqual({
      segment_id: "seg_1",
      from: input.from,
      subject: "A subject",
      html: "<p>Hi</p>",
      text: "Hi",
      name: "Issue iss_1",
    });
    // `send` must never be set here: sending is a separate, guarded step.
    expect(body).not.toHaveProperty("send");
    expect(body).not.toHaveProperty("scheduled_at");
  });

  it("refuses a segment ID that is not an ID, before any call", async () => {
    const { calls, fetchFn } = fakeFetch(() => json({ id: "x" }));
    const api = createResendBroadcasts({ apiKey: "re_secretkey", fetch: fetchFn });
    await expect(api.createBroadcast({ ...input, segmentId: "../emails" })).rejects.toMatchObject({
      code: "invalid_input",
    });
    expect(calls).toHaveLength(0);
  });

  it("does not trust an answer without a usable ID", async () => {
    for (const body of [{}, { id: "" }, { id: 5 }, { id: "a/b" }, { id: "x y" }]) {
      const { fetchFn } = fakeFetch(() => json(body));
      await expect(
        createResendBroadcasts({ apiKey: "re_secretkey", fetch: fetchFn }).createBroadcast(input),
      ).rejects.toMatchObject({ code: "provider_error", retryable: true });
    }
  });

  it("says a refusal is final and a rate limit or outage is worth another try, without the key", async () => {
    const answers: [number, boolean][] = [
      [401, false],
      [403, false],
      [422, false],
      [429, true],
      [500, true],
      [503, true],
    ];
    for (const [status, retryable] of answers) {
      const { fetchFn } = fakeFetch(() => json({ message: "re_secretkey is wrong" }, status));
      const error = await createResendBroadcasts({ apiKey: "re_secretkey", fetch: fetchFn })
        .createBroadcast(input)
        .catch((caught: unknown) => caught);
      expect(error, String(status)).toBeInstanceOf(EmailError);
      expect((error as EmailError).retryable, String(status)).toBe(retryable);
      expect((error as EmailError).message).not.toContain("re_secretkey");
    }
  });

  it("calls a lost connection worth another try", async () => {
    const api = createResendBroadcasts({
      apiKey: "re_secretkey",
      fetch: (async () => {
        throw new Error("network down re_secretkey");
      }) as typeof fetch,
    });
    const error = (await api
      .createBroadcast(input)
      .catch((caught: unknown) => caught)) as EmailError;
    expect(error.retryable).toBe(true);
    expect(error.message).not.toContain("re_secretkey");
  });
});

describe("sendBroadcast and getBroadcastStatus", () => {
  it("sends the one broadcast, with no time, by its ID", async () => {
    const { calls, fetchFn } = fakeFetch(() => json({ id: "bc_1" }));
    await createResendBroadcasts({ apiKey: "re_secretkey", fetch: fetchFn }).sendBroadcast("bc_1");
    expect(calls).toHaveLength(1);
    expect(calls[0]?.url).toBe("https://api.resend.com/broadcasts/bc_1/send");
    expect(calls[0]?.init.method).toBe("POST");
    expect(JSON.parse(String(calls[0]?.init.body))).toEqual({});
  });

  it("reads the status word, and gives an empty word when there is none", async () => {
    const draft = fakeFetch(() => json({ id: "bc_1", status: "draft" }));
    expect(
      await createResendBroadcasts({
        apiKey: "re_secretkey",
        fetch: draft.fetchFn,
      }).getBroadcastStatus("bc_1"),
    ).toBe("draft");
    expect(draft.calls[0]?.url).toBe("https://api.resend.com/broadcasts/bc_1");
    expect(draft.calls[0]?.init.method).toBe("GET");
    expect(draft.calls[0]?.init.body).toBeUndefined();
    const none = fakeFetch(() => json({ id: "bc_1" }));
    expect(
      await createResendBroadcasts({
        apiKey: "re_secretkey",
        fetch: none.fetchFn,
      }).getBroadcastStatus("bc_1"),
    ).toBe("");
  });

  it("refuses an ID that could point somewhere else, before any call", async () => {
    const { calls, fetchFn } = fakeFetch(() => json({}));
    const api = createResendBroadcasts({ apiKey: "re_secretkey", fetch: fetchFn });
    for (const id of ["", "../emails", "bc_1/send", "bc 1", "bc_1?x=1"]) {
      await expect(api.sendBroadcast(id), id).rejects.toMatchObject({ code: "invalid_input" });
      await expect(api.getBroadcastStatus(id), id).rejects.toMatchObject({ code: "invalid_input" });
    }
    expect(calls).toHaveLength(0);
  });
});
