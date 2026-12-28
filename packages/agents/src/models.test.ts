import { describe, expect, it } from "vitest";
import {
  costMicros,
  DEFAULT_MODEL,
  estimateTokens,
  MODEL_PRICES,
  ModelError,
  readModelReply,
  workersAiProvider,
} from "./models";

const sent = { system: "You help.", prompt: "Say hello.", maxTokens: 100 };

describe("costMicros", () => {
  it("prices a call from the table, in millionths of a dollar", () => {
    // 1,000,000 tokens in at 0.20 dollars and 1,000,000 out at 0.30 dollars.
    expect(costMicros("@cf/openai/gpt-oss-20b", 1_000_000, 1_000_000)).toBe(500_000);
    expect(costMicros("@cf/openai/gpt-oss-120b", 1_000_000, 0)).toBe(350_000);
  });

  it("rounds a small call up, so it never costs nothing", () => {
    expect(costMicros("@cf/openai/gpt-oss-20b", 1, 0)).toBe(1);
    expect(costMicros("@cf/openai/gpt-oss-20b", 0, 0)).toBe(0);
  });

  it("refuses a model that has no price", () => {
    expect(() => costMicros("@cf/made-up/model", 10, 10)).toThrow();
  });

  it("has a price for the default model", () => {
    expect(MODEL_PRICES[DEFAULT_MODEL]).toBeDefined();
  });
});

describe("readModelReply", () => {
  it("reads a chat answer", () => {
    const reply = readModelReply(
      {
        choices: [{ message: { content: "Hello." } }],
        usage: { prompt_tokens: 12, completion_tokens: 3 },
      },
      sent,
    );
    expect(reply).toEqual({ text: "Hello.", tokensIn: 12, tokensOut: 3 });
  });

  it("reads a responses answer and joins its text parts", () => {
    const reply = readModelReply(
      {
        output: [
          { type: "reasoning", summary: [] },
          {
            type: "message",
            content: [
              { type: "output_text", text: "Hel" },
              { type: "output_text", text: "lo." },
            ],
          },
        ],
        usage: { input_tokens: 20, output_tokens: 40 },
      },
      sent,
    );
    expect(reply).toEqual({ text: "Hello.", tokensIn: 20, tokensOut: 40 });
  });

  it("reads the older plain answer", () => {
    const reply = readModelReply(
      { response: "Hello.", usage: { prompt_tokens: 5, completion_tokens: 2 } },
      sent,
    );
    expect(reply).toEqual({ text: "Hello.", tokensIn: 5, tokensOut: 2 });
  });

  it("estimates the tokens, on the high side, when the model says nothing", () => {
    const reply = readModelReply({ response: "Hello there, friend." }, sent);
    expect(reply.tokensIn).toBe(estimateTokens("You help.Say hello."));
    expect(reply.tokensOut).toBe(estimateTokens("Hello there, friend."));
    expect(reply.tokensIn).toBeGreaterThan(0);
    expect(reply.tokensOut).toBeGreaterThan(0);
  });

  it("ignores a token count that is not a normal number", () => {
    const reply = readModelReply(
      { response: "Hi.", usage: { prompt_tokens: -4, completion_tokens: Number.NaN } },
      sent,
    );
    expect(reply.tokensIn).toBe(estimateTokens("You help.Say hello."));
    expect(reply.tokensOut).toBe(estimateTokens("Hi."));
  });

  it("refuses an answer with no text, or an answer of the wrong shape", () => {
    for (const raw of [
      null,
      "text",
      5,
      {},
      { response: "" },
      { response: "  " },
      { choices: [] },
    ]) {
      expect(() => readModelReply(raw, sent), JSON.stringify(raw)).toThrow(ModelError);
    }
    try {
      readModelReply({}, sent);
    } catch (problem) {
      expect((problem as ModelError).code).toBe("model_bad_reply");
    }
  });
});

describe("workersAiProvider", () => {
  it("calls the model through AI Gateway with the system text, the prompt and a token limit", async () => {
    const calls: unknown[][] = [];
    const provider = workersAiProvider(async (...args) => {
      calls.push(args);
      return { response: "Hi.", usage: { prompt_tokens: 4, completion_tokens: 1 } };
    });
    expect(provider.model).toBe(DEFAULT_MODEL);
    const reply = await provider.generate(sent);
    expect(reply.text).toBe("Hi.");
    expect(calls).toHaveLength(1);
    expect(calls[0]).toEqual([
      DEFAULT_MODEL,
      {
        messages: [
          { role: "system", content: "You help." },
          { role: "user", content: "Say hello." },
        ],
        max_tokens: 100,
      },
      { gateway: { id: "default" } },
    ]);
  });

  it("can use another model and another gateway", async () => {
    const calls: unknown[][] = [];
    const provider = workersAiProvider(
      async (...args) => {
        calls.push(args);
        return { response: "Hi." };
      },
      "@cf/openai/gpt-oss-120b",
      "my-gateway",
    );
    await provider.generate(sent);
    expect(calls[0]?.[0]).toBe("@cf/openai/gpt-oss-120b");
    expect(calls[0]?.[2]).toEqual({ gateway: { id: "my-gateway" } });
  });

  it("turns any failure into model_failed and keeps none of its text", async () => {
    const provider = workersAiProvider(async () => {
      throw new Error("secret prompt text and an address a@example.com");
    });
    const caught = await provider.generate(sent).catch((problem: unknown) => problem);
    expect(caught).toBeInstanceOf(ModelError);
    expect((caught as ModelError).code).toBe("model_failed");
    expect((caught as ModelError).message).toBe("model_failed");
    expect(JSON.stringify(caught)).not.toContain("example.com");
  });
});
