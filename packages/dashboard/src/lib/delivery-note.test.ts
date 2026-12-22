import { describe, expect, it } from "vitest";
import { deliveryNote } from "./issues";

const counts = (delivered: number, bounced: number, complained: number) => ({
  delivered,
  bounced,
  complained,
});

describe("deliveryNote", () => {
  it("says nothing before the email was sent, or when the list had no numbers", () => {
    for (const status of ["queued", "sending", "failed", "cancelled"] as const) {
      expect(deliveryNote({ status, delivery: counts(5, 0, 0) })).toBeNull();
    }
    expect(deliveryNote({ status: "sent" })).toBeNull();
  });

  it("says plainly that Resend has not reported yet", () => {
    expect(deliveryNote({ status: "sent", delivery: counts(0, 0, 0) })).toBe(
      "No report from Resend yet",
    );
  });

  it("gives delivered always, and bounced and spam only when there are some", () => {
    expect(deliveryNote({ status: "sent", delivery: counts(4210, 0, 0) })).toBe("4,210 delivered");
    expect(deliveryNote({ status: "sent", delivery: counts(4210, 3, 0) })).toBe(
      "4,210 delivered, 3 bounced",
    );
    expect(deliveryNote({ status: "sent", delivery: counts(4210, 3, 1) })).toBe(
      "4,210 delivered, 3 bounced, 1 marked as spam",
    );
    expect(deliveryNote({ status: "sent", delivery: counts(0, 2, 0) })).toBe(
      "0 delivered, 2 bounced",
    );
    expect(deliveryNote({ status: "sent", delivery: counts(10, 0, 4) })).toBe(
      "10 delivered, 4 marked as spam",
    );
  });
});
