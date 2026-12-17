import { describe, expect, it } from "vitest";
import { mailApp } from "./mail-app";

describe("mailApp", () => {
  it("opens Gmail for a Gmail address", () => {
    expect(mailApp("someone@gmail.com")).toEqual({
      label: "Open Gmail",
      href: "https://mail.google.com",
    });
    expect(mailApp("someone@GoogleMail.com").label).toBe("Open Gmail");
  });

  it("opens the email app for any other address", () => {
    expect(mailApp("someone@example.test")).toEqual({
      label: "Open your email app",
      href: "mailto:",
    });
  });

  it("does not trust text that only looks like Gmail", () => {
    expect(mailApp("someone@gmail.com.example.test").label).toBe("Open your email app");
  });
});
