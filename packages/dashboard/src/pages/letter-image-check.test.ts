import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  type ImageCheck,
  type ImageResult,
  imageCheckSummary,
  imageSize,
  imagesByTrouble,
  newsletterWritingApi,
} from "../lib/newsletter-writing";
import { ImageCheckResult, LetterImageCheck } from "./letter-image-check";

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

const picture = (
  src: string,
  status: ImageResult["status"],
  notes: string[] = [],
  size: Partial<ImageResult> = {},
): ImageResult => ({
  src,
  status,
  bytes: status === "broken" ? null : 80_000,
  width: status === "broken" ? null : 800,
  height: status === "broken" ? null : 400,
  notes,
  ...size,
});
const check = (images: ImageResult[], extra: Partial<ImageCheck> = {}): ImageCheck => ({
  checkedAt: "2026-12-30T10:00:00Z",
  total: images.length,
  truncated: false,
  totalBytes: 240_000,
  images,
  ...extra,
});

describe("imageSize", () => {
  it("uses KB below a million bytes and MB above", () => {
    expect(imageSize(340_000)).toBe("340 KB");
    expect(imageSize(999_999)).toBe("1000 KB");
    expect(imageSize(1_000_000)).toBe("1 MB");
    expect(imageSize(1_250_000)).toBe("1.3 MB");
  });
});

describe("imageCheckSummary", () => {
  it("says there are no pictures", () => {
    expect(imageCheckSummary(check([], { totalBytes: 0 }))).toBe("This letter has no pictures.");
  });

  it("gives the count and the weight, and says no problems", () => {
    expect(imageCheckSummary(check([picture("/a", "ok")], { totalBytes: 80_000 }))).toBe(
      "Checked 1 picture. They weigh 80 KB. No problems found.",
    );
    expect(imageCheckSummary(check([picture("/a", "ok"), picture("/b", "ok")]))).toBe(
      "Checked 2 pictures. They weigh 240 KB. No problems found.",
    );
  });

  it("counts missing and the ones that need a look, in plain words", () => {
    expect(imageCheckSummary(check([picture("/a", "broken")]))).toContain("1 is missing.");
    expect(
      imageCheckSummary(
        check([picture("/a", "broken"), picture("/b", "broken"), picture("/c", "warning")]),
      ),
    ).toBe("Checked 3 pictures. They weigh 240 KB. 2 are missing, 1 needs a look.");
    expect(
      imageCheckSummary(check([picture("/a", "warning"), picture("/b", "warning")])),
    ).toContain("2 need a look.");
  });

  it("says when only the first pictures were checked", () => {
    expect(imageCheckSummary(check([picture("/a", "ok")], { total: 35, truncated: true }))).toBe(
      "The letter has 35 pictures. The first 1 were checked. They weigh 240 KB. No problems found.",
    );
  });
});

describe("imagesByTrouble", () => {
  it("puts missing first, then the ones that need a look, then fine", () => {
    expect(
      imagesByTrouble([
        picture("/ok", "ok"),
        picture("/warn", "warning"),
        picture("/gone", "broken"),
      ]).map((i) => i.src),
    ).toEqual(["/gone", "/warn", "/ok"]);
  });

  it("keeps the order inside a group, and does not change the list it was given", () => {
    const images = [picture("/w2", "warning"), picture("/ok", "ok"), picture("/w1", "warning")];
    expect(imagesByTrouble(images).map((i) => i.src)).toEqual(["/w2", "/w1", "/ok"]);
    expect(images.map((i) => i.src)).toEqual(["/w2", "/ok", "/w1"]);
  });
});

describe("ImageCheckResult", () => {
  const all = check([
    picture("/media/fine", "ok", [], { bytes: 80_000, width: 800, height: 400 }),
    picture("/media/gone", "broken", ["The file is not on your site any more."]),
    picture("/media/big", "warning", ["The file is 1.3 MB.", "It has no alt text."], {
      bytes: 1_300_000,
      width: 3000,
      height: 2000,
    }),
  ]);
  const html = render(() => createElement(ImageCheckResult, { check: all }));

  it("says the result in a polite status line", () => {
    expect(html).toMatch(/<p role="status"[^>]*>Checked 3 pictures\./);
  });

  it("gives every picture an icon and a word, never colour alone", () => {
    for (const word of ["Missing", "Needs a look", "Fine"]) expect(html).toContain(word);
    expect(html.match(/<svg[^>]*aria-hidden="true"/g)?.length).toBe(3);
  });

  it("shows the size and pixels of a picture that exists, and none for a missing one", () => {
    expect(html).toContain("(1.3 MB, 3000 by 2000 pixels)");
    expect(html).toContain("(80 KB, 800 by 400 pixels)");
    expect(html.match(/ by \d+ pixels/g)).toHaveLength(2);
  });

  it("shows every note of a picture", () => {
    expect(html).toContain("The file is 1.3 MB.");
    expect(html).toContain("It has no alt text.");
    expect(html).toContain("The file is not on your site any more.");
  });

  it("lists the missing picture first and the fine one last", () => {
    expect(html.indexOf("/media/gone")).toBeLessThan(html.indexOf("/media/big"));
    expect(html.indexOf("/media/big")).toBeLessThan(html.indexOf("/media/fine"));
  });

  it("makes only the missing picture red", () => {
    expect(html.match(/text-danger-ink/g)).toHaveLength(1);
  });

  it("shows no list when there are no pictures", () => {
    const empty = render(() =>
      createElement(ImageCheckResult, { check: check([], { totalBytes: 0 }) }),
    );
    expect(empty).toContain("This letter has no pictures.");
    expect(empty).not.toContain("<ul");
  });

  it("lists a picture that is used twice twice", () => {
    const twice = render(() =>
      createElement(ImageCheckResult, {
        check: check([picture("/media/same", "ok"), picture("/media/same", "ok")]),
      }),
    );
    expect(twice.match(/<li/g)).toHaveLength(2);
  });
});

describe("LetterImageCheck", () => {
  const html = render(() => createElement(LetterImageCheck, { letterId: "ndr_one" }));

  it("has a button with an icon and the words 'Check the pictures'", () => {
    expect(html).toContain("Check the pictures");
    expect(html).not.toContain("Check the pictures again");
    expect(html).toMatch(/<svg[^>]*aria-hidden="true"/);
    expect(html).not.toContain('disabled=""');
    expect(html).not.toContain("bg-accent");
  });

  it("says what it looks for and that it is only advice", () => {
    expect(html).toContain("big files, very wide pictures, missing alt text and missing files");
    expect(html).toContain("It is only advice. It does not stop you from sending.");
  });

  it("shows no result and no error before the button is pressed", () => {
    expect(html).not.toContain('role="status"');
    expect(html).not.toContain('role="alert"');
  });

  it("says 'again' and shows the result when there is one", () => {
    const done = render(() =>
      createElement(LetterImageCheck, {
        letterId: "ndr_one",
        initial: check([picture("/media/gone", "broken")]),
      }),
    );
    expect(done).toContain("Check the pictures again");
    expect(done).toContain("1 is missing");
  });
});

describe("the picture check call", () => {
  it("posts an empty JSON body to the letter's route, with the ID made safe for an address", async () => {
    const calls: { url: string; init: RequestInit }[] = [];
    vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      return new Response(JSON.stringify(check([])), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    });
    await newsletterWritingApi.imageCheck("ndr_a/../b");
    expect(calls[0]?.url).toBe("/api/v1/newsletter-drafts/ndr_a%2F..%2Fb/image-check");
    expect(calls[0]?.init.method).toBe("POST");
    expect(calls[0]?.init.body).toBe("{}");
  });
});
