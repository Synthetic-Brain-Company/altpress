import { describe, expect, it } from "vitest";
import { BOUNCE_LIMIT, listHealth, percentText, SPAM_LIMIT } from "./list-health";
import type { SubscriberCounts } from "./subscribers";

function counts(by: Partial<SubscriberCounts["byStatus"]>): SubscriberCounts {
  const byStatus = { pending: 0, confirmed: 0, unsubscribed: 0, bounced: 0, complained: 0, ...by };
  return { total: Object.values(byStatus).reduce((a, b) => a + b, 0), byStatus };
}

describe("percentText", () => {
  it("shows one decimal and a percent sign", () => {
    expect(percentText(0)).toBe("0.0%");
    expect(percentText(0.25)).toBe("0.3%");
    expect(percentText(1.94)).toBe("1.9%");
  });
});

describe("listHealth", () => {
  it("says there is not enough data for a list nobody has confirmed on", () => {
    const health = listHealth(counts({ pending: 4 }));
    expect(health.banner.state).toBe("empty");
    expect(health.banner.title).toBe("Not enough readers to judge yet");
    expect(health.cards.map((card) => card.state)).toEqual(["none", "none", "ok", "none"]);
  });

  it("says the list is in good shape when both rates are under their limits", () => {
    const health = listHealth(counts({ confirmed: 995, bounced: 5 }));
    expect(health.banner).toMatchObject({
      state: "good",
      title: "Your list is in good shape",
    });
    const [bounce, spam] = health.cards;
    expect(bounce).toMatchObject({ id: "bounce", value: "0.5%", state: "ok" });
    expect(spam).toMatchObject({ id: "spam", value: "0.0%", state: "ok" });
  });

  it("counts everyone who ever confirmed, not the people still waiting", () => {
    // 100 who confirmed (90 now, 10 bounced). 50 waiting do not change the rate.
    const health = listHealth(counts({ confirmed: 90, bounced: 10, pending: 50 }));
    expect(health.cards[0]).toMatchObject({ value: "10.0%", state: "over" });
  });

  it("asks for attention when the bounce rate is over its limit", () => {
    const health = listHealth(counts({ confirmed: 90, bounced: 10 }));
    expect(health.banner.state).toBe("attention");
    expect(health.banner.title).toBe("Your list needs attention");
    expect(health.cards[0]?.limit).toBe(`Stay under ${BOUNCE_LIMIT}%`);
  });

  it("asks for attention when the spam rate is over its limit", () => {
    const health = listHealth(counts({ confirmed: 990, complained: 10 }));
    expect(health.cards[1]).toMatchObject({ id: "spam", value: "1.0%", state: "over" });
    expect(health.cards[1]?.limit).toBe(`Stay under ${SPAM_LIMIT}%`);
    expect(health.banner.state).toBe("attention");
  });

  it("shows the people who never confirmed, and says quiet readers are not counted yet", () => {
    const health = listHealth(counts({ confirmed: 10, pending: 3 }));
    const never = health.cards.find((card) => card.id === "never");
    expect(never).toMatchObject({ value: "3", state: "ok" });
    const quiet = health.cards.find((card) => card.id === "quiet");
    expect(quiet).toMatchObject({ value: "Not counted yet", state: "none" });
    expect(quiet?.note).toContain("reading insights");
  });

  it("lists the problems that were already handled, with plain numbers", () => {
    const health = listHealth(counts({ confirmed: 10, bounced: 2, complained: 1 }));
    expect(health.handled).toEqual([
      "2 addresses stopped working. They are paused and get no more email.",
      "1 person marked an email as spam. They are unsubscribed.",
    ]);
    expect(listHealth(counts({ confirmed: 10 })).handled).toEqual([]);
  });
});
