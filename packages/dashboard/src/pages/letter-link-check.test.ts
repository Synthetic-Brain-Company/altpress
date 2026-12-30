import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  type LinkCheck,
  type LinkResult,
  linkCheckSummary,
  linksByTrouble,
  newsletterWritingApi,
} from "../lib/newsletter-writing";
import { LetterLinkCheck, LinkCheckResult } from "./letter-link-check";

afterEach(() => vi.unstubAllGlobals());

function render(node: () => ReturnType<typeof createElement>) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, retryOnMount: false } },
  });
  return renderToString(createElement(QueryClientProvider, { client }, node())).replaceAll(
    "<!-- -->",
    "",
  );
}

const link = (
  url: string,
  status: LinkResult["status"],
  code: number | null = null,
): LinkResult => ({
  url,
  status,
  code,
  note: `Note for ${url}`,
});
const check = (links: LinkResult[], extra: Partial<LinkCheck> = {}): LinkCheck => ({
  checkedAt: "2026-12-30T10:00:00Z",
  total: links.length,
  truncated: false,
  links,
  ...extra,
});

describe("linkCheckSummary", () => {
  it("says there are no links", () => {
    expect(linkCheckSummary(check([]))).toBe("This letter has no links.");
  });

  it("says no problems when all is well, for one link and for many", () => {
    expect(linkCheckSummary(check([link("/a", "ok")]))).toBe("Checked 1 link. No problems found.");
    expect(linkCheckSummary(check([link("/a", "ok"), link("/b", "skipped")]))).toBe(
      "Checked 2 links. No problems found.",
    );
  });

  it("counts broken, no answer and not sure, in plain words", () => {
    expect(linkCheckSummary(check([link("/a", "broken")]))).toBe("Checked 1 link. 1 is broken.");
    expect(
      linkCheckSummary(
        check([
          link("/a", "broken"),
          link("/b", "broken"),
          link("/c", "unreachable"),
          link("/d", "unsure"),
          link("/e", "ok"),
        ]),
      ),
    ).toBe("Checked 5 links. 2 are broken, 1 did not answer, 1 is not sure.");
  });

  it("says when only the first links were checked", () => {
    const links = [link("/a", "ok"), link("/b", "broken")];
    expect(linkCheckSummary(check(links, { total: 35, truncated: true }))).toBe(
      "The letter has 35 links. The first 2 were checked. 1 is broken.",
    );
  });
});

describe("linksByTrouble", () => {
  it("puts broken first, then no answer, not sure, not checked, works", () => {
    const sorted = linksByTrouble([
      link("/ok", "ok"),
      link("/skip", "skipped"),
      link("/unsure", "unsure"),
      link("/none", "unreachable"),
      link("/broken", "broken"),
    ]);
    expect(sorted.map((l) => l.url)).toEqual(["/broken", "/none", "/unsure", "/skip", "/ok"]);
  });

  it("keeps the order inside a group, and does not change the list it was given", () => {
    const links = [link("/b2", "broken"), link("/ok", "ok"), link("/b1", "broken")];
    expect(linksByTrouble(links).map((l) => l.url)).toEqual(["/b2", "/b1", "/ok"]);
    expect(links.map((l) => l.url)).toEqual(["/b2", "/ok", "/b1"]);
  });
});

describe("LinkCheckResult", () => {
  const all = check([
    link("https://good.example.com/a", "ok", 200),
    link("https://gone.example.com/a", "broken", 404),
    link("https://slow.example.com/a", "unreachable"),
    link("https://blocked.example.com/a", "unsure", 403),
    link("mailto:a@example.com", "skipped"),
  ]);
  const html = render(() => createElement(LinkCheckResult, { check: all }));

  it("says the result in a polite status line", () => {
    expect(html).toMatch(/<p role="status"[^>]*>Checked 5 links\./);
  });

  it("gives every link an icon and a word, never colour alone", () => {
    for (const word of ["Broken", "No answer", "Not sure", "Not checked", "Works"]) {
      expect(html).toContain(word);
    }
    expect(html.match(/<svg[^>]*aria-hidden="true"/g)?.length).toBe(5);
  });

  it("shows the code, the address and the note of each link", () => {
    expect(html).toContain("(404)");
    expect(html).toContain("(403)");
    expect(html).toContain("https://gone.example.com/a");
    expect(html).toContain("Note for https://gone.example.com/a");
  });

  it("lists the broken link before the one that works", () => {
    expect(html.indexOf("gone.example.com")).toBeLessThan(html.indexOf("good.example.com"));
  });

  it("makes only the broken link red", () => {
    expect(html.match(/text-danger-ink/g)).toHaveLength(1);
  });

  it("shows a result with no list when there are no links", () => {
    const empty = render(() => createElement(LinkCheckResult, { check: check([]) }));
    expect(empty).toContain("This letter has no links.");
    expect(empty).not.toContain("<ul");
  });
});

describe("LetterLinkCheck", () => {
  const html = render(() => createElement(LetterLinkCheck, { letterId: "ndr_one" }));

  it("has a button with an icon and the words 'Check the links'", () => {
    expect(html).toContain("Check the links");
    expect(html).not.toContain("Check the links again");
    expect(html).toMatch(/<svg[^>]*aria-hidden="true"/);
    expect(html).not.toContain('disabled=""');
    expect(html).not.toContain("bg-accent");
  });

  it("says it is only advice and can take a while", () => {
    expect(html).toContain("It is only advice. It does not stop you from sending.");
    expect(html).toContain("It can take a minute.");
  });

  it("shows no result and no error before the button is pressed", () => {
    expect(html).not.toContain('role="status"');
    expect(html).not.toContain('role="alert"');
  });

  it("says 'again' and shows the result when there is one", () => {
    const done = render(() =>
      createElement(LetterLinkCheck, {
        letterId: "ndr_one",
        initial: check([link("/a", "broken", 404)]),
      }),
    );
    expect(done).toContain("Check the links again");
    expect(done).toContain("1 is broken");
  });
});

describe("the link check call", () => {
  it("posts an empty JSON body to the letter's route, with the ID made safe for an address", async () => {
    const calls: { url: string; init: RequestInit }[] = [];
    vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      return new Response(JSON.stringify(check([])), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    });
    await newsletterWritingApi.linkCheck("ndr_a/../b");
    expect(calls[0]?.url).toBe("/api/v1/newsletter-drafts/ndr_a%2F..%2Fb/link-check");
    expect(calls[0]?.init.method).toBe("POST");
    expect(calls[0]?.init.body).toBe("{}");
  });
});
