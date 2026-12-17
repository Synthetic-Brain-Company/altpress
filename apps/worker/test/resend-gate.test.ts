import { describe, expect, it } from "vitest";
import { createGate } from "../src/resend-gate";

/** A fake clock. Sleeping calls wait in a list, and `run` wakes them in time order. */
function setup() {
  let time = 1_000_000;
  const starts: number[] = [];
  const sleepers: { at: number; wake: () => void }[] = [];
  const forward = createGate({
    now: () => time,
    sleep: (ms) => new Promise<void>((wake) => sleepers.push({ at: time + ms, wake })),
    fetch: async () => {
      starts.push(time);
      return new Response("ok");
    },
  });
  async function run() {
    for (let guard = 0; guard < 1000; guard++) {
      await Promise.resolve();
      await new Promise((resolve) => setTimeout(resolve, 0));
      const next = sleepers.sort((a, b) => a.at - b.at).shift();
      if (!next) return;
      time = Math.max(time, next.at);
      next.wake();
    }
  }
  return { forward, starts, run, setTime: (value: number) => (time = value) };
}

const call = (url = "https://api.resend.com/emails") =>
  new Request(url, { method: "POST", headers: { authorization: "Bearer re_x" } });

describe("ResendGate", () => {
  it("never lets more than 10 calls start in one second", async () => {
    const { forward, starts, run } = setup();
    const done = Promise.all(Array.from({ length: 25 }, () => forward(call())));
    await run();
    await done;
    expect(starts).toHaveLength(25);
    for (let i = 10; i < starts.length; i++) {
      expect((starts[i] as number) - (starts[i - 10] as number)).toBeGreaterThanOrEqual(1000);
    }
  });

  it("lets a call through at once after a quiet time", async () => {
    const { forward, starts, setTime } = setup();
    await forward(call());
    setTime(2_000_000);
    await forward(call());
    expect(starts[1]).toBe(2_000_000);
  });

  it("sends only to Resend over https", async () => {
    const { forward, starts } = setup();
    for (const url of [
      "https://evil.example.com/emails",
      "http://api.resend.com/emails",
      "https://api.resend.com.evil.example/emails",
      "https://api.resend.com:8443/emails",
    ]) {
      const response = await forward(call(url));
      expect(response.status, url).toBe(400);
    }
    expect(starts).toHaveLength(0);
  });
});
