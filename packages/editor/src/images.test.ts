import { describe, expect, it } from "vitest";
import { extractImages } from "./images";

const ID = (n: number) => `med_${"a".repeat(21)}${String(n).padStart(3, "0")}`;
const image = (src: unknown, alt?: unknown) => ({ type: "image", attrs: { src, alt } });
const doc = (...content: unknown[]) => ({ type: "doc", content });

describe("extractImages", () => {
  it("lists our own pictures in order, with their alt text", () => {
    expect(
      extractImages(
        doc(
          image(`/media/${ID(1)}`, "One"),
          { type: "paragraph" },
          image(`/media/${ID(2)}`, "Two"),
        ),
      ),
    ).toEqual([
      { src: `/media/${ID(1)}`, alt: "One" },
      { src: `/media/${ID(2)}`, alt: "Two" },
    ]);
  });

  it("lists a picture each time it is used", () => {
    expect(extractImages(doc(image(`/media/${ID(1)}`), image(`/media/${ID(1)}`)))).toHaveLength(2);
  });

  it("finds a picture inside another block", () => {
    const nested = doc({ type: "blockquote", content: [image(`/media/${ID(3)}`, "Deep")] });
    expect(extractImages(nested)).toEqual([{ src: `/media/${ID(3)}`, alt: "Deep" }]);
  });

  it("cleans the alt text and gives an empty one when there is none", () => {
    expect(extractImages(doc(image(`/media/${ID(1)}`, "  Two\n words  ")))[0]?.alt).toBe(
      "Two words",
    );
    expect(extractImages(doc(image(`/media/${ID(1)}`)))[0]?.alt).toBe("");
    expect(extractImages(doc(image(`/media/${ID(1)}`, 42)))[0]?.alt).toBe("");
  });

  it("leaves out any picture that is not one of our uploads", () => {
    expect(
      extractImages(
        doc(
          image("https://example.com/a.png"),
          image("/media/not-an-id"),
          image(`/media/${ID(1)}/extra`),
          image(null),
          image(undefined),
        ),
      ),
    ).toEqual([]);
  });

  it("lists only picture blocks, even if another block has an address in it", () => {
    expect(
      extractImages(
        doc({ type: "embed", attrs: { src: `/media/${ID(1)}` } }, image(`/media/${ID(2)}`)),
      ),
    ).toEqual([{ src: `/media/${ID(2)}`, alt: "" }]);
  });

  it("stops at 100 pictures", () => {
    const many = Array.from({ length: 120 }, () => image(`/media/${ID(1)}`));
    expect(extractImages(doc(...many))).toHaveLength(100);
  });

  it("gives nothing for a value that is not a document", () => {
    expect(extractImages(null)).toEqual([]);
    expect(extractImages("text")).toEqual([]);
    expect(extractImages({})).toEqual([]);
  });
});
