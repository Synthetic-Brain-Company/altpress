import { describe, expect, it } from "vitest";
import { type InviteBatch, inviteSummary, sendInvites } from "./confirm-invites";
import { ApiProblem } from "./settings-api";

const batch = (
  sent: number,
  waiting: number,
  failed = 0,
  problem: string | null = null,
): InviteBatch => ({
  sent,
  failed,
  waiting,
  problem,
});
const queue = (...answers: (InviteBatch | Error)[]) => {
  let calls = 0;
  return {
    send: async () => {
      const next = answers[calls++];
      if (!next) throw new Error("called too often");
      if (next instanceof Error) throw next;
      return next;
    },
    calls: () => calls,
  };
};

describe("sendInvites", () => {
  it("asks again until nobody is waiting, and adds up", async () => {
    const q = queue(batch(10, 12), batch(10, 2), batch(2, 0));
    const seen: [number, number][] = [];
    const out = await sendInvites(q.send, (sent, waiting) => seen.push([sent, waiting]));
    expect(out).toEqual({ sent: 22, waiting: 0, message: null, stopped: "none" });
    expect(seen).toEqual([
      [10, 12],
      [20, 2],
      [22, 0],
    ]);
  });

  it("stops at a problem the site reports, and keeps the count", async () => {
    const q = queue(batch(10, 5), batch(2, 3, 3, "No key."));
    const out = await sendInvites(q.send, () => {});
    expect(out).toEqual({ sent: 12, waiting: 3, message: "No key.", stopped: "problem" });
    expect(q.calls()).toBe(2);
  });

  it("stops when a call fails, with the message", async () => {
    const q = queue(batch(10, 5), new ApiProblem("network_error", "No connection.", null));
    expect(await sendInvites(q.send, () => {})).toEqual({
      sent: 10,
      waiting: 5,
      message: "No connection.",
      stopped: "problem",
    });
    const odd = queue(new Error("x"));
    expect((await sendInvites(odd.send, () => {})).message).toBe(
      "Something went wrong. Try again.",
    );
  });

  it("does not loop for ever when a call does nothing", async () => {
    const q = queue(batch(0, 4), batch(0, 4));
    const out = await sendInvites(q.send, () => {});
    expect(out.stopped).toBe("problem");
    expect(q.calls()).toBe(1);
  });

  it("stops when asked, before the next call", async () => {
    const control = new AbortController();
    const q = queue(batch(10, 5), batch(5, 0));
    const out = await sendInvites(q.send, () => control.abort(), control.signal);
    expect(out).toEqual({ sent: 10, waiting: 5, message: null, stopped: "cancelled" });
    expect(q.calls()).toBe(1);
  });
});

describe("inviteSummary", () => {
  it("says how many, and how many are left", () => {
    const done = { message: null, stopped: "none" as const };
    expect(inviteSummary({ sent: 1204, waiting: 0, ...done })).toBe(
      "Confirmation emails sent to 1,204 people.",
    );
    expect(inviteSummary({ sent: 1, waiting: 0, ...done })).toBe(
      "Confirmation emails sent to 1 person.",
    );
    expect(inviteSummary({ sent: 10, waiting: 1, ...done })).toBe(
      "Confirmation emails sent to 10 people. 1 person still waiting.",
    );
  });
});
