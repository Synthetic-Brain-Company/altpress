import { afterEach, describe, expect, it, vi } from "vitest";
import {
  EMAIL_PREVIEW_HINT,
  EMAIL_SUBJECT_HINT,
  emailLengthHint,
  saveSeoField,
} from "./post-settings";

afterEach(() => vi.unstubAllGlobals());

describe("the email fields", () => {
  it("save the subject line and the preview text one at a time with a PATCH", async () => {
    const bodies: unknown[] = [];
    vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
      bodies.push([url, init.method, JSON.parse(String(init.body))]);
      return new Response(
        JSON.stringify({
          seoTitle: "",
          seoDescription: "",
          slug: "s",
          emailSubject: "Who pays?",
          emailPreview: "",
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    });
    const result = await saveSeoField("pst_x", "emailSubject", "Who pays?");
    await saveSeoField("pst_x", "emailPreview", "A line.");
    expect(result.emailSubject).toBe("Who pays?");
    expect(bodies).toEqual([
      ["/api/v1/posts/pst_x", "PATCH", { emailSubject: "Who pays?" }],
      ["/api/v1/posts/pst_x", "PATCH", { emailPreview: "A line." }],
    ]);
  });

  it("have a length hint for the inbox, and singular for one character", () => {
    expect(emailLengthHint(42, EMAIL_SUBJECT_HINT)).toBe(
      "42 characters. About 50 show best in an inbox.",
    );
    expect(emailLengthHint(1, EMAIL_PREVIEW_HINT)).toBe(
      "1 character. About 90 show best in an inbox.",
    );
  });
});
