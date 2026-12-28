/**
 * The one door to a model (D-111). A helper agent never calls a model by itself: it asks `runModel`,
 * which checks the pause switches and the monthly cap first and writes the run log after. The model
 * is never given a key. A Workers AI call uses the `AI` binding, which needs none.
 */

/** What a model gave back, in the one shape the rest of AltPress reads. */
export interface ModelReply {
  text: string;
  tokensIn: number;
  tokensOut: number;
}

export interface ModelInput {
  system: string;
  prompt: string;
  /** The most the model may write. It also caps what one run can cost. */
  maxTokens: number;
}

export interface ModelProvider {
  /** The model name, such as `@cf/openai/gpt-oss-20b`. It must be in `MODEL_PRICES`. */
  model: string;
  generate(input: ModelInput): Promise<ModelReply>;
}

/** The price of one million tokens, in millionths of a US dollar. 200,000 means 0.20 dollars. */
export interface ModelPrice {
  inMicrosPerMillion: number;
  outMicrosPerMillion: number;
}

/**
 * The models an agent may use. A model that is not here cannot run, so a call can never cost
 * "nothing" by mistake. Prices are from the Cloudflare model pages (Workers AI, 28 Dec 2026).
 * Check them when you add a model.
 */
export const MODEL_PRICES: Readonly<Record<string, ModelPrice>> = {
  "@cf/openai/gpt-oss-20b": { inMicrosPerMillion: 200_000, outMicrosPerMillion: 300_000 },
  "@cf/openai/gpt-oss-120b": { inMicrosPerMillion: 350_000, outMicrosPerMillion: 750_000 },
};

/** The model an agent uses until the owner picks another (a later change). */
export const DEFAULT_MODEL = "@cf/openai/gpt-oss-20b";

/** The cost of one call in millionths of a dollar. It rounds up, so a run never costs less than it did. */
export function costMicros(model: string, tokensIn: number, tokensOut: number): number {
  const price = MODEL_PRICES[model];
  if (!price) throw new Error("This model has no price.");
  return Math.ceil(
    (tokensIn * price.inMicrosPerMillion + tokensOut * price.outMicrosPerMillion) / 1_000_000,
  );
}

/** A guess of the tokens in a text, used only when a model does not say. It is high on purpose. */
export function estimateTokens(text: string): number {
  return Math.ceil(text.length / 3);
}

function count(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) && value >= 0
    ? Math.ceil(value)
    : null;
}

/**
 * Reads the answer of `env.AI.run`. The Cloudflare pages do not show the answer of every model, so
 * this reads the three shapes in use: `{ choices: [{ message: { content } }] }` (chat),
 * `{ output: [{ type: "message", content: [{ text }] }] }` (responses) and `{ response }` (older).
 * Anything else is refused. When the model gives no token counts, they are estimated from the text.
 */
export function readModelReply(raw: unknown, sent: ModelInput): ModelReply {
  const body = (typeof raw === "object" && raw !== null ? raw : {}) as Record<string, unknown>;

  let text: string | null = null;
  const choice = (body.choices as { message?: { content?: unknown } }[] | undefined)?.[0];
  if (typeof choice?.message?.content === "string") text = choice.message.content;
  if (text === null && Array.isArray(body.output)) {
    const parts: string[] = [];
    for (const item of body.output as { type?: unknown; content?: unknown }[]) {
      if (item?.type !== "message" || !Array.isArray(item.content)) continue;
      for (const part of item.content as { type?: unknown; text?: unknown }[]) {
        if (part?.type === "output_text" && typeof part.text === "string") parts.push(part.text);
      }
    }
    if (parts.length > 0) text = parts.join("");
  }
  if (text === null && typeof body.response === "string") text = body.response;
  if (text === null || text.trim() === "") throw new ModelError("model_bad_reply");

  const usage = (body.usage ?? {}) as Record<string, unknown>;
  const tokensIn =
    count(usage.prompt_tokens) ??
    count(usage.input_tokens) ??
    estimateTokens(sent.system + sent.prompt);
  const tokensOut =
    count(usage.completion_tokens) ?? count(usage.output_tokens) ?? estimateTokens(text);
  return { text, tokensIn, tokensOut };
}

/** A failure with a stable code. The text of the failure is never kept: it could hold the prompt. */
export class ModelError extends Error {
  readonly code: "model_failed" | "model_bad_reply" | "model_unpriced";
  constructor(code: ModelError["code"]) {
    super(code);
    this.name = "ModelError";
    this.code = code;
  }
}

/** The part of the Cloudflare `AI` binding that we use. */
export type AiRun = (model: string, input: unknown, options: unknown) => Promise<unknown>;

/** Calls Workers AI through AI Gateway. The `default` gateway is made on the first call. */
export function workersAiProvider(
  run: AiRun,
  model: string = DEFAULT_MODEL,
  gatewayId = "default",
): ModelProvider {
  return {
    model,
    async generate(input) {
      let raw: unknown;
      try {
        raw = await run(
          model,
          {
            messages: [
              { role: "system", content: input.system },
              { role: "user", content: input.prompt },
            ],
            max_tokens: input.maxTokens,
          },
          { gateway: { id: gatewayId } },
        );
      } catch {
        throw new ModelError("model_failed");
      }
      return readModelReply(raw, input);
    },
  };
}
