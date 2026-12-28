import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { PackPage, ResearchPack } from "../lib/research";
import { ApiProblem } from "../lib/settings-api";
import { PackView, Research } from "./research";

// The page links to the Agents page. A link needs the router, which these tests do not start.
vi.mock("@tanstack/react-router", async () => {
  const { createElement: h } = await import("react");
  return {
    Link: ({ to, children }: { to: string; children: unknown }) =>
      h("a", { href: to }, children as string),
  };
});

function render(
  node: (client: QueryClient) => ReturnType<typeof createElement>,
  seed: (c: QueryClient) => void = () => {},
) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, retryOnMount: false } },
  });
  seed(client);
  // React puts a comment between two pieces of text. A reader never sees it, so it is removed.
  return renderToString(createElement(QueryClientProvider, { client }, node(client))).replaceAll(
    "<!-- -->",
    "",
  );
}
const page = (seed?: (c: QueryClient) => void) => render(() => createElement(Research), seed);

function failQuery(client: QueryClient, key: unknown[], error: ApiProblem) {
  client
    .getQueryCache()
    .build(client, { queryKey: key })
    .setState({ status: "error", error, fetchStatus: "idle" } as never);
}
const savedKey = (client: QueryClient) =>
  client.setQueryData(["search-key"], { saved: true, lastFour: "1234" });
const list =
  (items: PackPage["items"], nextCursor: string | null = null) =>
  (client: QueryClient) =>
    client.setQueryData(["research-packs"], {
      pages: [{ items, nextCursor }],
      pageParams: [undefined],
    });

const pack = (over: Partial<ResearchPack> = {}): ResearchPack => ({
  id: "rpk_one",
  question: "What is the UPI fee?",
  summary: "The fee is small.",
  facts: [{ text: "The fee is 0.3 percent.", sources: [1, 2] }],
  unconfirmed: [],
  sources: [
    {
      n: 1,
      url: "https://www.example.com/a",
      title: "Fee notice",
      publishedDate: "2026-12-01T00:00:00.000Z",
    },
    { n: 2, url: "https://news.example.org/b", title: "", publishedDate: "" },
  ],
  createdAt: "2026-12-15T12:00:00.000Z",
  ...over,
});

describe("the Research screen", () => {
  it("says what the agent does, that it only reads, and links back to Agents", () => {
    const html = page();
    expect(html).toContain("<h1");
    expect(html).toContain("Research</h1>");
    expect(html).toContain("It only reads. It never publishes, sends or deletes anything.");
    expect(html).toContain('href="/agents"');
  });

  it("has a question box with a label, a help line and one main button that starts off", () => {
    const html = page();
    expect(html).toContain('for="research-question"');
    expect(html).toContain("Your question");
    expect(html).toContain("Use 3 to 500 characters.");
    const button = html.split("<button").find((chunk) => chunk.includes("Run research")) ?? "";
    expect(button.split(">")[0]).toContain('disabled=""');
    expect(button.split(">")[0]).toContain("bg-accent");
    expect(html.match(/Run research/g)).toHaveLength(1);
  });

  it("uses no em dash anywhere on the page", () => {
    expect(page(list([]))).not.toContain("\u2014");
    expect(page(savedKey)).not.toContain("\u2014");
  });
});

describe("the Exa key card", () => {
  it("says it is checking before the answer comes", () => {
    expect(page()).toContain("Checking the key");
  });

  it("when no key is saved, says the agent cannot search and asks for the key", () => {
    const html = page((c) => c.setQueryData(["search-key"], { saved: false, lastFour: "" }));
    expect(html).toContain("No key saved yet. The Research agent cannot search without one.");
    expect(html).toContain("Exa API key");
    expect(html).toContain('type="password"');
    expect(html).toContain("Save key");
    expect(html).not.toContain("Remove key");
  });

  it("when a key is saved, shows only its last 4 characters and offers to replace or remove it", () => {
    const html = page(savedKey);
    expect(html).toContain("Key saved. It ends in 1234.");
    expect(html).toContain("Replace the key");
    expect(html).toContain("Remove key");
    expect(html).not.toContain("No key saved yet");
  });

  it("starts with Save key off, because nothing is typed", () => {
    const save =
      page(savedKey)
        .split("<button")
        .find((chunk) => chunk.includes("Save key")) ?? "";
    expect(save.split(">")[0]).toContain('disabled=""');
  });

  it("is not shown to an editor, who may not read the key, but the question box is", () => {
    const html = page((c) =>
      failQuery(
        c,
        ["search-key"],
        new ApiProblem("not_allowed", "Only the owner can see the helper agents.", null),
      ),
    );
    expect(html).not.toContain("Exa key");
    expect(html).not.toContain("Only the owner can see");
    expect(html).toContain("Ask a question");
  });

  it("shows another problem, with a way to try again", () => {
    const html = page((c) =>
      failQuery(
        c,
        ["search-key"],
        new ApiProblem("internal_error", "Something went wrong on our side. Try again.", null),
      ),
    );
    expect(html).toContain("Exa key");
    expect(html).toContain("Something went wrong on our side. Try again.");
    expect(html).toContain("Try again");
  });

  it("says the searches are paid to Exa and count against the budget", () => {
    const html = page(savedKey);
    expect(html).toContain("Searches are paid to Exa");
    expect(html).toContain("monthly budget on the Agents page");
  });
});

describe("the list of earlier packs", () => {
  it("says it is loading", () => {
    expect(page()).toContain("Loading packs");
  });

  it("has an empty state", () => {
    const html = page(list([]));
    expect(html).toContain("No packs yet. Ask a question above and the first pack will show here.");
    expect(html).not.toContain("Show more");
  });

  it("lists each pack with its question and date", () => {
    const html = page(
      list([
        {
          id: "rpk_a",
          question: "First question?",
          summary: "S",
          createdAt: "2026-12-15T12:00:00.000Z",
        },
        {
          id: "rpk_b",
          question: "Second question?",
          summary: "S",
          createdAt: "2026-12-14T12:00:00.000Z",
        },
      ]),
    );
    expect(html).toContain("First question?");
    expect(html).toContain("Second question?");
    expect(html).toContain("15 Dec 2026");
    expect(html).toContain("14 Dec 2026");
    expect(html).not.toContain("No packs yet");
    expect(html).not.toContain("Show more");
  });

  it("offers Show more only when there is another page", () => {
    const item = {
      id: "rpk_a",
      question: "Q?",
      summary: "S",
      createdAt: "2026-12-15T12:00:00.000Z",
    };
    expect(page(list([item], "next-cursor"))).toContain("Show more");
    expect(page(list([item], null))).not.toContain("Show more");
  });

  it("shows a problem with a way to try again", () => {
    const html = page((c) =>
      failQuery(
        c,
        ["research-packs"],
        new ApiProblem("internal_error", "The packs could not be read.", null),
      ),
    );
    expect(html).toContain("The packs could not be read.");
    expect(html).toContain("Try again");
  });
});

describe("a research pack", () => {
  const view = (p: ResearchPack) => render(() => createElement(PackView, { pack: p }));

  it("marks the pack as the agent's work and tells the writer to check it", () => {
    const html = view(pack());
    expect(html).toContain("What is the UPI fee?");
    expect(html).toContain("Research pack by the Research agent, 15 Dec 2026.");
    expect(html).toContain("Check every claim before you use it.");
    expect(html).toContain("The fee is small.");
    expect(html).toContain("bg-agent-solid");
  });

  it("links every fact to its sources, in a new tab, with names for a screen reader", () => {
    const html = view(pack());
    expect(html).toContain("The fee is 0.3 percent.");
    expect(html).toContain('aria-label="Source 1: Fee notice"');
    expect(html).toContain('aria-label="Source 2: news.example.org"');
    expect(html).toContain('href="https://www.example.com/a"');
    expect(html).toContain('target="_blank"');
    expect(html).toContain('rel="noopener noreferrer"');
    for (const tag of html.match(/<a [^>]*target="_blank"[^>]*>/g) ?? []) {
      expect(tag).toContain('rel="noopener noreferrer"');
    }
  });

  it("lists the sources with their site and date", () => {
    const html = view(pack());
    expect(html).toContain("Sources");
    expect(html).toContain("example.com, 1 Dec 2026");
    expect(html).toContain("news.example.org");
    expect(html).toContain("(opens in a new tab)");
  });

  it("shows claims that could not be confirmed with a warning icon and a plain heading", () => {
    const html = view(pack({ unconfirmed: ["The fee may change next year."] }));
    expect(html).toContain("Could not confirm");
    expect(html).toContain("The fee may change next year.");
    expect(html).toContain("No source backs these claims. Do not use them without checking.");
    expect(html).toContain("lucide-triangle-alert");
  });

  it("has no unconfirmed section when there is nothing to confirm", () => {
    expect(view(pack())).not.toContain("Could not confirm");
  });

  it("says so when no fact could be tied to a source", () => {
    expect(view(pack({ facts: [] }))).toContain("No fact could be tied to a source.");
  });

  it("never makes a link from an address that is not http or https", () => {
    const html = view(
      pack({
        facts: [{ text: "A claim.", sources: [1] }],
        sources: [{ n: 1, url: "javascript:alert(1)", title: "Bad page", publishedDate: "" }],
      }),
    );
    expect(html).not.toContain("javascript:");
    expect(html).not.toContain("<a ");
    expect(html).toContain("Bad page");
  });

  it("shows text from a page as text, never as markup", () => {
    const html = view(pack({ summary: "<img src=x onerror=alert(1)>" }));
    expect(html).not.toContain("<img");
    expect(html).toContain("&lt;img");
  });
});
