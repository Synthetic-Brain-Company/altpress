import { describe, expect, it } from "vitest";
import { maskedKey, recordPurpose, recordState } from "./email-sending";

describe("recordPurpose", () => {
  it("explains the three records in plain words", () => {
    expect(recordPurpose("DKIM")).toBe("DKIM: signs each email");
    expect(recordPurpose("spf")).toBe("SPF: allows Resend to send");
    expect(recordPurpose("DMARC")).toBe("DMARC: tells inboxes what to do with fakes");
  });

  it("keeps the name of a record it does not know", () => {
    expect(recordPurpose("MX")).toBe("MX");
    expect(recordPurpose("")).toBe("Other record");
  });
});

describe("recordState", () => {
  it("counts only verified as connected", () => {
    expect(recordState("verified")).toBe("connected");
    for (const status of ["pending", "not_started", "failed", "temporary_failure", ""]) {
      expect(recordState(status)).toBe("needs_setup");
    }
  });
});

describe("maskedKey", () => {
  it("hides all but the last 4 characters", () => {
    expect(maskedKey("8f2a")).toBe(`${"•".repeat(20)}8f2a`);
  });

  it("shows only dots when there are no characters to show", () => {
    expect(maskedKey("")).toBe("•".repeat(20));
  });
});
