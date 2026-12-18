import { getSchema } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Picture } from "./image-extension";
import {
  NOT_A_PICTURE,
  PICTURE_ACCEPT,
  pictureApi,
  pictureFiles,
  pictureNode,
  uploadingLabel,
} from "./images";
import { ApiProblem } from "./settings-api";

const file = (name: string, type: string) => new File(["x"], name, { type });

afterEach(() => vi.unstubAllGlobals());

describe("pictureFiles", () => {
  it("keeps the four picture types and drops everything else", () => {
    const kept = pictureFiles([
      file("a.png", "image/png"),
      file("b.svg", "image/svg+xml"),
      file("c.jpg", "image/jpeg"),
      file("d.txt", "text/plain"),
      file("e.gif", "image/gif"),
      file("f.webp", "image/webp"),
      file("g.avif", "image/avif"),
      file("h", ""),
    ]);
    expect(kept.map((f) => f.name)).toEqual(["a.png", "c.jpg", "e.gif", "f.webp"]);
  });

  it("gives an empty list for nothing", () => {
    expect(pictureFiles(null)).toEqual([]);
    expect(pictureFiles(undefined)).toEqual([]);
    expect(PICTURE_ACCEPT).toBe("image/jpeg,image/png,image/gif,image/webp");
  });
});

describe("the picture block", () => {
  it("has the saved address and size and an empty description", () => {
    expect(pictureNode({ url: "/media/med_x", width: 4, height: 3 })).toEqual({
      type: "image",
      attrs: { src: "/media/med_x", alt: "", width: 4, height: 3 },
    });
    expect(pictureNode({ url: "/media/med_x", width: 4, height: 3 }, "A door").attrs.alt).toBe(
      "A door",
    );
  });

  it("is a block the editor knows, so a post with pictures does not open read-only", () => {
    const schema = getSchema([StarterKit, Picture]);
    const doc = {
      type: "doc",
      content: [
        { type: "paragraph", content: [{ type: "text", text: "Before" }] },
        pictureNode(
          { url: "/media/med_abcdefghijklmnopqrstuvwx", width: 640, height: 480 },
          "A red door",
        ),
        { type: "paragraph" },
      ],
    };
    const node = schema.nodeFromJSON(doc);
    expect(() => node.check()).not.toThrow();
    expect(node.toJSON()).toEqual(doc);
    // Without the block, the same post would not fit the editor.
    const plain = getSchema([StarterKit]);
    expect(() => plain.nodeFromJSON(doc).check()).toThrow();
  });

  it("says how many pictures are being added", () => {
    expect(uploadingLabel(1)).toBe("Adding a picture…");
    expect(uploadingLabel(3)).toBe("Adding 3 pictures…");
    expect(NOT_A_PICTURE).toContain("JPEG, PNG, GIF or WebP");
  });
});

describe("pictureApi.upload", () => {
  it("sends the file as a form, with no JSON content type, to the media address", async () => {
    const calls: { url: string; init: RequestInit }[] = [];
    vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      return new Response(
        JSON.stringify({
          id: "med_x",
          url: "/media/med_x",
          filename: "a.png",
          contentType: "image/png",
          size: 1,
          width: 2,
          height: 3,
        }),
        { status: 201 },
      );
    });
    const result = await pictureApi.upload(file("a.png", "image/png"));
    expect(result.url).toBe("/media/med_x");
    expect(calls[0]?.url).toBe("/api/v1/media");
    expect(calls[0]?.init.method).toBe("POST");
    expect(calls[0]?.init.headers).toBeUndefined();
    const body = calls[0]?.init.body;
    expect(body).toBeInstanceOf(FormData);
    expect(body instanceof FormData ? body.get("file") : null).toBeInstanceOf(File);
  });

  it("shows the server's words when it refuses", async () => {
    vi.stubGlobal(
      "fetch",
      async () =>
        new Response(
          JSON.stringify({
            error: { code: "invalid_input", message: "This picture is too big.", field: "file" },
          }),
          { status: 400 },
        ),
    );
    await expect(pictureApi.upload(file("a.png", "image/png"))).rejects.toMatchObject({
      message: "This picture is too big.",
      field: "file",
    });
    await expect(pictureApi.upload(file("a.png", "image/png"))).rejects.toBeInstanceOf(ApiProblem);
  });
});
