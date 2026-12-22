import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiProblem, settingsApi } from "./settings-api";

type Call = { url: string; init: RequestInit | undefined };
const calls: Call[] = [];

function answer(status: number, body: unknown) {
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
    calls.push({ url, init });
    return new Response(JSON.stringify(body), { status });
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
  calls.length = 0;
});

describe("the webhook calls", () => {
  it("reads the status", async () => {
    answer(200, { connected: true, secretLastFour: "ab12" });
    expect(await settingsApi.webhook()).toEqual({ connected: true, secretLastFour: "ab12" });
    expect(calls[0]?.url).toBe("/api/v1/settings/email/webhook");
  });

  it("saves the secret with PUT, as JSON", async () => {
    answer(200, { connected: true, secretLastFour: "ab12" });
    await settingsApi.saveWebhook("whsec_madeUpSecretForTests123456");
    expect(calls[0]?.url).toBe("/api/v1/settings/email/webhook");
    expect(calls[0]?.init?.method).toBe("PUT");
    expect(JSON.parse(String(calls[0]?.init?.body))).toEqual({
      signingSecret: "whsec_madeUpSecretForTests123456",
    });
  });

  it("passes on the plain message when the secret has the wrong shape", async () => {
    answer(400, {
      error: {
        code: "invalid_input",
        message: "Paste the signing secret that starts with whsec_.",
        field: "signingSecret",
      },
    });
    const problem = await settingsApi.saveWebhook("nope").catch((e) => e);
    expect(problem).toBeInstanceOf(ApiProblem);
    expect(problem.message).toBe("Paste the signing secret that starts with whsec_.");
  });
});
