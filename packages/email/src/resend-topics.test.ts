import { describe, expect, it } from "vitest";
import { createResendAdmin, createResendBroadcasts, EmailError } from "./index";

type Call = { url: string; init: RequestInit };

function fakeFetch(respond: () => Response) {
  const calls: Call[] = [];
  const fetchFn = async (input: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(input), init: init ?? {} });
    return respond();
  };
  return { calls, fetchFn: fetchFn as typeof fetch };
}

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const topic = {
  name: "Weekly newsletter",
  description: "One a week.",
  defaultSubscription: "opt_in",
} as const;

describe("createTopic", () => {
  it("asks Resend for a public topic with the words and the default, and gives back the ID", async () => {
    const { calls, fetchFn } = fakeFetch(() =>
      json({ object: "topic", id: "b6d24b8e-af0b-4c3c-be0c-359bbd97381e" }),
    );
    const id = await createResendAdmin({ apiKey: "made-up-key", fetch: fetchFn }).createTopic(
      topic,
    );
    expect(id).toBe("b6d24b8e-af0b-4c3c-be0c-359bbd97381e");
    expect(calls).toHaveLength(1);
    expect(calls[0]?.url).toBe("https://api.resend.com/topics");
    expect(calls[0]?.init.method).toBe("POST");
    expect(JSON.parse(String(calls[0]?.init.body))).toEqual({
      name: "Weekly newsletter",
      description: "One a week.",
      default_subscription: "opt_in",
      visibility: "public",
    });
  });

  it("sends opt_out as it was given", async () => {
    const { calls, fetchFn } = fakeFetch(() => json({ id: "abc-123" }));
    await createResendAdmin({ apiKey: "made-up-key", fetch: fetchFn }).createTopic({
      ...topic,
      defaultSubscription: "opt_out",
    });
    expect(JSON.parse(String(calls[0]?.init.body)).default_subscription).toBe("opt_out");
  });

  it("fails, and is not worth a retry by itself, when Resend sends no usable ID", async () => {
    for (const body of [{}, { id: "has spaces" }, { id: 7 }, null]) {
      const { fetchFn } = fakeFetch(() => json(body));
      await expect(
        createResendAdmin({ apiKey: "made-up-key", fetch: fetchFn }).createTopic(topic),
      ).rejects.toBeInstanceOf(EmailError);
    }
  });

  it("passes on a refusal from Resend without the key in the message", async () => {
    const { fetchFn } = fakeFetch(() => json({ message: "bad" }, 422));
    const error = await createResendAdmin({ apiKey: "made-up-key", fetch: fetchFn })
      .createTopic(topic)
      .catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(EmailError);
    expect((error as EmailError).status).toBe(422);
    expect((error as EmailError).message).not.toContain("made-up-key");
  });
});

describe("createBroadcast with a topic", () => {
  const base = {
    segmentId: "seg_1",
    from: "hello@news.example.test",
    subject: "A subject",
    html: "<p>Hi</p>",
    text: "Hi",
    name: "Issue iss_1",
  };

  it("sends the topic ID as topic_id", async () => {
    const { calls, fetchFn } = fakeFetch(() => json({ id: "bc-1" }));
    await createResendBroadcasts({ apiKey: "made-up-key", fetch: fetchFn }).createBroadcast({
      ...base,
      topicId: "topic-1",
    });
    expect(JSON.parse(String(calls[0]?.init.body)).topic_id).toBe("topic-1");
  });

  it("leaves topic_id out when there is no topic", async () => {
    const { calls, fetchFn } = fakeFetch(() => json({ id: "bc-1" }));
    await createResendBroadcasts({ apiKey: "made-up-key", fetch: fetchFn }).createBroadcast(base);
    expect(Object.keys(JSON.parse(String(calls[0]?.init.body)))).not.toContain("topic_id");
  });

  it("refuses a topic ID that is not a plain ID, before it calls Resend", async () => {
    const { calls, fetchFn } = fakeFetch(() => json({ id: "bc-1" }));
    await expect(
      createResendBroadcasts({ apiKey: "made-up-key", fetch: fetchFn }).createBroadcast({
        ...base,
        topicId: "../segments",
      }),
    ).rejects.toBeInstanceOf(EmailError);
    expect(calls).toEqual([]);
  });
});
