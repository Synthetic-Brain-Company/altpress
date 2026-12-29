import { type InfiniteData, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { LetterDraft, LetterPage } from "../lib/newsletter-writing";
import type { PostItem, PostPage } from "../lib/posts";
import type { PackPage } from "../lib/research";
import { ApiProblem } from "../lib/settings-api";
import {
  DeleteLetter,
  DraftView,
  Earlier,
  NewsletterWriting,
  PackPicker,
  PostPicker,
} from "./newsletter-writing";

// The page links to other pages. A link needs the router, which these tests do not start.
vi.mock("@tanstack/react-router", async () => {
  const { createElement: h } = await import("react");
  return {
    Link: ({
      to,
      params,
      children,
    }: {
      to: string;
      params?: Record<string, string>;
      children: unknown;
    }) => h("a", { href: to.replace("$id", params?.id ?? "") }, children as string),
  };
});

function render(
  node: () => ReturnType<typeof createElement>,
  seed: (c: QueryClient) => void = () => {},
) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, retryOnMount: false } },
  });
  seed(client);
  // React puts a comment between two pieces of text. A reader never sees it, so it is removed.
  return renderToString(createElement(QueryClientProvider, { client }, node())).replaceAll(
    "<!-- -->",
    "",
  );
}
const page = (seed?: (c: QueryClient) => void) =>
  render(() => createElement(NewsletterWriting), seed);

const post = (over: Partial<PostItem> = {}): PostItem => ({
  id: "pst_one",
  kind: "post",
  title: "The UPI fee",
  subtitle: "",
  slug: "the-upi-fee",
  status: "published",
  delivery: "none",
  createdBy: "person",
  seoTitle: "",
  seoDescription: "",
  emailSubject: "",
  emailPreview: "",
  tags: [],
  category: null,
  cover: null,
  author: null,
  scheduledAt: null,
  publishedAt: "2026-12-01T10:00:00Z",
  createdAt: "2026-12-01T10:00:00Z",
  updatedAt: "2026-12-01T10:00:00Z",
  ...over,
});

const posts =
  (items: PostItem[], nextCursor: string | null = null) =>
  (c: QueryClient) =>
    c.setQueryData<InfiniteData<PostPage, string | null>>(["posts", "letter-picker", ""], {
      pages: [
        {
          data: items,
          nextCursor,
          counts: { all: items.length, draft: 0, scheduled: 0, published: 0 },
        },
      ],
      pageParams: [null],
    });

const draft = (over: Partial<LetterDraft> = {}): LetterDraft => ({
  id: "ndr_one",
  postId: "pst_draft",
  title: "This week: fees",
  note: "",
  subjects: ["Subject A", "Subject B", "Subject C", "Subject D", "Subject E"],
  previews: ["Preview one", "Preview two", "Preview three"],
  sourcePostIds: ["pst_one"],
  researchPackId: "",
  createdAt: "2026-12-15T10:00:00Z",
  ...over,
});

const letters =
  (items: LetterDraft[], nextCursor: string | null = null) =>
  (c: QueryClient) =>
    c.setQueryData<InfiniteData<LetterPage, string | undefined>>(["newsletter-drafts"], {
      pages: [{ items, nextCursor }],
      pageParams: [undefined],
    });

function failQuery(client: QueryClient, key: unknown[], error: ApiProblem) {
  client
    .getQueryCache()
    .build(client, { queryKey: key })
    .setState({ status: "error", error, fetchStatus: "idle" } as never);
}

describe("the Newsletter writing page", () => {
  it("says what the agent does and what it never does", () => {
    const html = page();
    expect(html).toContain("Newsletter writing");
    expect(html).toContain(
      "It only reads what is already in AltPress: your posts and, if you pick one, a research pack. It never sends, publishes or deletes anything.",
    );
    expect(html).toContain('href="/agents"');
  });

  it("has one main button, named for what it does, off until a post is picked", () => {
    const html = page(posts([post()]));
    expect(html.match(/bg-accent /g)).toHaveLength(1);
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>[\s\S]*?Write the letter/);
    expect(html).toContain("Pick 1 to 5 posts.");
  });

  it("lists posts with a checkbox, a status with an icon and a word, and a date", () => {
    const html = page(
      posts([
        post(),
        post({ id: "pst_two", title: "A draft", status: "draft", publishedAt: null }),
        post({ id: "pst_page", title: "About page", kind: "page" }),
      ]),
    );
    expect(html).toContain("The UPI fee");
    expect(html).toContain("A draft");
    expect(html).toContain("Published");
    expect(html).toContain("Draft");
    expect(html.match(/type="checkbox"/g)).toHaveLength(2);
    expect(html).not.toContain("About page");
    expect(html).toContain('for="letter-search"');
    expect(html).toContain("Search your posts");
  });

  it("has loading, empty and error states for the posts", () => {
    expect(page()).toContain("Loading posts…");
    expect(page(posts([]))).toContain("You have no posts yet. Write a post first, then come back.");
    const html = page((c) =>
      failQuery(
        c,
        ["posts", "letter-picker", ""],
        new ApiProblem("x", "The posts did not load.", null),
      ),
    );
    expect(html).toContain("The posts did not load.");
    expect(html).toContain("Try again");
  });

  it("offers more posts when there are more", () => {
    expect(page(posts([post()], "next"))).toContain("Show more posts");
    expect(page(posts([post()], null))).not.toContain("Show more posts");
  });

  it("has a labelled note box with a limit", () => {
    const html = page();
    expect(html).toContain('for="letter-note"');
    expect(html).toContain("A note for the agent (optional)");
    expect(html).toContain("Up to 500 characters.");
  });

  it("has loading, empty and error states for earlier letters", () => {
    expect(page()).toContain("Loading letters…");
    expect(page(letters([]))).toContain("No letters yet. Pick some posts above");
    const html = page((c) =>
      failQuery(c, ["newsletter-drafts"], new ApiProblem("x", "The letters did not load.", null)),
    );
    expect(html).toContain("The letters did not load.");
  });

  it("lists earlier letters newest first with their date, and offers more", () => {
    const html = page(letters([draft(), draft({ id: "ndr_two", title: "Older letter" })], "next"));
    expect(html.indexOf("This week: fees")).toBeLessThan(html.indexOf("Older letter"));
    expect(html).toContain("15 Dec 2026");
    expect(html).toContain("Show more");
  });
});

describe("DraftView", () => {
  const html = render(() => createElement(DraftView, { draft: draft({ note: "Open with fees" }) }));

  it("says an agent wrote it, that it is a draft and that nothing was sent", () => {
    expect(html).toContain("Letter by the Newsletter writing agent, 15 Dec 2026.");
    expect(html).toContain("It is a draft. Nothing was sent.");
    expect(html).toContain("border-l-agent-solid");
    expect(html).toContain("Your note: Open with fees");
  });

  it("has a copy button for each of the 5 subject lines and 3 preview texts", () => {
    for (let n = 1; n <= 5; n++) expect(html).toContain(`aria-label="Copy subject line ${n}"`);
    for (let n = 1; n <= 3; n++) expect(html).toContain(`aria-label="Copy preview text ${n}"`);
    expect(html.match(/>Copy</g)).toHaveLength(8);
    expect(html).toContain("Subject E");
    expect(html).toContain("Preview three");
  });

  it("has a Use in the email button for each subject line and preview text", () => {
    for (let n = 1; n <= 5; n++) {
      expect(html).toContain(`aria-label="Use subject line ${n} in the email"`);
    }
    for (let n = 1; n <= 3; n++) {
      expect(html).toContain(`aria-label="Use preview text ${n} in the email"`);
    }
    expect(html.match(/>Use in the email</g)).toHaveLength(8);
    expect(html).toContain("The post title stays as it is.");
  });

  it("opens the draft post in the editor with a quiet button", () => {
    expect(html).toContain('href="/posts/pst_draft"');
    expect(html).toContain("Open the draft in the editor");
    expect(html).not.toContain("bg-accent ");
  });

  it("says a research pack was used, only when one was", () => {
    const used = render(() =>
      createElement(DraftView, { draft: draft({ researchPackId: "rpk_one" }) }),
    );
    expect(used).toContain(
      "It also used a research pack. Check each fact in the letter against the pack.",
    );
    expect(html).not.toContain("It also used a research pack");
  });

  it("leaves out the note line when there is no note, and names an untitled letter", () => {
    const plain = render(() => createElement(DraftView, { draft: draft({ title: "" }) }));
    expect(plain).not.toContain("Your note");
    expect(plain).toContain("Untitled letter");
  });
});

describe("PostPicker and Earlier with a state set from outside", () => {
  const six = ["a", "b", "c", "d", "e", "f"].map((id) => post({ id, title: `Post ${id}` }));

  it("turns off every unpicked box once 5 are picked, and keeps the picked ones on", () => {
    const html = render(
      () => createElement(PostPicker, { picked: ["a", "b", "c", "d", "e"], onToggle: () => {} }),
      posts(six),
    );
    const boxes = html.match(/<input[^>]*type="checkbox"[^>]*>/g) ?? [];
    expect(boxes).toHaveLength(6);
    expect(boxes.filter((box) => box.includes('disabled=""'))).toHaveLength(1);
    expect(boxes.filter((box) => box.includes('checked=""'))).toHaveLength(5);
    expect(html).toContain("5 of 5 posts picked That is the most.");
  });

  it("leaves every box on while fewer than 5 are picked", () => {
    const html = render(
      () => createElement(PostPicker, { picked: ["a"], onToggle: () => {} }),
      posts(six),
    );
    expect(html).not.toContain('disabled=""');
    expect(html).toContain("1 of 5 post picked");
  });

  it("marks the letter that is open", () => {
    const html = render(
      () => createElement(Earlier, { onOpen: () => {}, openId: "ndr_two" }),
      letters([draft(), draft({ id: "ndr_two", title: "Older letter" })]),
    );
    expect(html.match(/aria-current="true"/g)).toHaveLength(1);
    expect(html.indexOf('aria-current="true"')).toBeGreaterThan(html.indexOf("Older letter") - 200);
  });
});

describe("PackPicker", () => {
  const packs = (items: PackPage["items"]) => (c: QueryClient) =>
    c.setQueryData<PackPage>(["research-packs", "letter"], { items, nextCursor: null });
  const list = [
    {
      id: "rpk_one",
      question: "What is the UPI fee?",
      summary: "S",
      createdAt: "2026-12-15T10:00:00Z",
    },
    { id: "rpk_two", question: "Who pays it?", summary: "S", createdAt: "2026-12-10T10:00:00Z" },
  ];
  const view = (value: string, seed: (c: QueryClient) => void) =>
    render(() => createElement(PackPicker, { value, onChange: () => {} }), seed);

  it("has a labelled list with a no-pack choice first, and each pack by question and date", () => {
    const html = view("", packs(list));
    expect(html).toContain('for="letter-pack"');
    expect(html).toContain("A research pack (optional)");
    expect(html.indexOf("No research pack")).toBeLessThan(html.indexOf("What is the UPI fee?"));
    expect(html).toContain("What is the UPI fee? (15 Dec 2026)");
    expect(html).toContain("Who pays it? (10 Dec 2026)");
    expect(html).toContain("The agent reads only the facts that have a source");
    expect(html).not.toMatch(/<select[^>]*disabled/);
  });

  it("shows the picked pack as selected, and no pack when the picked one is not in the list", () => {
    const picked = view("rpk_two", packs(list));
    expect(picked).toMatch(/<option value="rpk_two" selected/);
    const gone = view("rpk_deleted", packs(list));
    expect(gone).toMatch(/<option value="" selected/);
    expect(gone).not.toMatch(/<option value="rpk_two" selected/);
  });

  it("has loading, empty and error states, and the list is off in each", () => {
    const loading = view("", () => {});
    expect(loading).toContain("Loading packs…");
    expect(loading).toMatch(/<select[^>]*disabled/);
    const empty = view("", packs([]));
    expect(empty).toContain(
      "You have no research packs yet. Ask the Research agent a question first.",
    );
    expect(empty).toMatch(/<select[^>]*disabled/);
    const broken = view("", (c) =>
      failQuery(c, ["research-packs", "letter"], new ApiProblem("x", "Down.", null)),
    );
    expect(broken).toContain("The packs did not load. You can still write the letter without one.");
  });

  it("sits in the Write a letter form before the note", () => {
    const html = page();
    expect(html.indexOf('id="letter-pack"')).toBeGreaterThan(-1);
    expect(html.indexOf('id="letter-pack"')).toBeLessThan(html.indexOf('id="letter-note"'));
  });
});

describe("DeleteLetter", () => {
  const view = (startConfirming: boolean) =>
    render(() =>
      createElement(DeleteLetter, { draft: draft(), onDeleted: () => {}, startConfirming }),
    );

  it("shows one quiet button first, and no question yet", () => {
    const html = view(false);
    expect(html).toContain("Delete this letter");
    expect(html).not.toContain("30 days");
    expect(html).not.toContain("Keep letter");
    expect(html).not.toContain("bg-accent ");
  });

  it("asks once before it deletes, and says what happens to the draft and the lines", () => {
    const html = view(true);
    expect(html).toContain("Delete this letter and its draft post?");
    expect(html).toContain("The draft post goes to the trash for 30 days.");
    expect(html).toContain(
      "If you restore the post from the trash, the letter and its lines come back.",
    );
    expect(html).toContain("After 30 days both are deleted for good.");
    expect(html).toContain("Delete letter");
    expect(html).toContain("Keep letter");
    expect(html).not.toContain("Delete this letter<");
  });

  it("is a labelled group and the delete button has an icon and a word", () => {
    const html = view(true);
    expect(html).toContain('aria-label="Confirm delete"');
    expect(html).toMatch(/<svg[^>]*aria-hidden="true"[^>]*>[\s\S]*?<\/svg>Delete letter/);
  });

  it("is on the page only when a letter is open", () => {
    expect(page(letters([draft()]))).not.toContain("Delete this letter");
  });
});
