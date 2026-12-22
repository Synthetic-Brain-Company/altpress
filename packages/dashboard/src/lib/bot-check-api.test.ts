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

describe("the bot check calls", () => {
  it("reads botCheck from the settings", async () => {
    const value = { enabled: true, siteKey: "0x4AAAAAAsite", secretLastFour: "9f3a" };
    answer(200, { email: {}, botCheck: value });
    expect(await settingsApi.botCheck()).toEqual(value);
    expect(calls[0]?.url).toBe("/api/v1/settings");
  });

  it("saves both keys with PUT, as JSON", async () => {
    answer(200, { enabled: true, siteKey: "a", secretLastFour: "b" });
    await settingsApi.saveBotCheck("0x4AAAAAAsite", "0x4AAAAAAsecret");
    expect(calls[0]?.url).toBe("/api/v1/settings/bot-check");
    expect(calls[0]?.init?.method).toBe("PUT");
    expect(JSON.parse(String(calls[0]?.init?.body))).toEqual({
      siteKey: "0x4AAAAAAsite",
      secretKey: "0x4AAAAAAsecret",
    });
  });

  it("turns the check off with DELETE", async () => {
    answer(200, { enabled: false, siteKey: "", secretLastFour: "" });
    await settingsApi.turnOffBotCheck();
    expect(calls[0]?.url).toBe("/api/v1/settings/bot-check");
    expect(calls[0]?.init?.method).toBe("DELETE");
  });

  it("passes on the plain message when Turnstile refuses the secret key", async () => {
    answer(400, {
      error: {
        code: "invalid_input",
        message: "Turnstile does not accept this secret key.",
        field: "secretKey",
      },
    });
    const problem = await settingsApi.saveBotCheck("0x4AAAAAAsite", "wrong-key").catch((e) => e);
    expect(problem).toBeInstanceOf(ApiProblem);
    expect(problem.message).toBe("Turnstile does not accept this secret key.");
    expect(problem.field).toBe("secretKey");
  });
});
