import { env } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import { createApp } from "../src/app";

const BASE_URL = "http://localhost:8787";

/** A stand-in for the Images binding. It records what was asked and answers with fake bytes. */
function fakeImages(fail = false) {
  const calls: { width?: number; fit?: string; format?: string }[] = [];
  const images = {
    input() {
      const call: (typeof calls)[number] = {};
      calls.push(call);
      const chain = {
        transform(options: { width?: number; fit?: string }) {
          call.width = options.width;
          call.fit = options.fit;
          return chain;
        },
        async output(options: { format?: string }) {
          if (fail) throw new Error("the Images service is down");
          call.format = options.format;
          return { response: () => new Response(`${options.format}-${call.width}`) };
        },
      };
      return chain;
    },
  };
  return { images: images as unknown as ImagesBinding, calls };
}

let counter = 0;
/** A new picture ID every time, so a copy kept by an earlier test cannot answer. */
function newId() {
  counter += 1;
  return `med_${crypto.randomUUID().replaceAll("-", "").slice(0, 20)}${String(counter).padStart(4, "0")}`;
}

async function store(contentType = "image/png") {
  const id = newId();
  await env.BUCKET.put(`media/${id}`, "original-bytes", { httpMetadata: { contentType } });
  return id;
}

/** The body as text. A picture body is bytes, so it is read as bytes. */
const body = async (res: Response) => new TextDecoder().decode(await res.arrayBuffer());

const get = (path: string, images?: ImagesBinding) =>
  createApp().request(`${BASE_URL}${path}`, {}, { ...env, IMAGES: images } as unknown as Env);

const SAME = "&type=same";

describe("a smaller copy for an email (type=same)", () => {
  it("keeps a PNG as a PNG, a JPEG as a JPEG and a WebP as a WebP", async () => {
    for (const type of ["image/png", "image/jpeg", "image/webp"]) {
      const id = await store(type);
      const { images, calls } = fakeImages();
      const res = await get(`/media/${id}?w=1200${SAME}`, images);
      expect(res.status).toBe(200);
      expect(res.headers.get("content-type")).toBe(type);
      expect(await body(res)).toBe(`${type}-1200`);
      expect(calls).toEqual([{ width: 1200, fit: "scale-down", format: type }]);
    }
  });

  it("is still a WebP when type=same is not asked for", async () => {
    const id = await store("image/png");
    const { images, calls } = fakeImages();
    const res = await get(`/media/${id}?w=1200`, images);
    expect(res.headers.get("content-type")).toBe("image/webp");
    expect(calls[0]?.format).toBe("image/webp");
  });

  it("sends a GIF as it is, so it keeps its frames, and does not use the Images binding", async () => {
    const id = await store("image/gif");
    const { images, calls } = fakeImages();
    const res = await get(`/media/${id}?w=1200${SAME}`, images);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("image/gif");
    expect(await body(res)).toBe("original-bytes");
    expect(calls).toHaveLength(0);
  });

  it("is kept for a year, cannot run anything, and is kept apart from the WebP copy", async () => {
    const id = await store("image/png");
    const { images, calls } = fakeImages();
    const same = await get(`/media/${id}?w=1200${SAME}`, images);
    expect(same.headers.get("cache-control")).toBe("public, max-age=31536000, immutable");
    expect(same.headers.get("x-content-type-options")).toBe("nosniff");
    expect(same.headers.get("content-security-policy")).toContain("sandbox");
    const webp = await get(`/media/${id}?w=1200`, images);
    expect(await body(webp)).toBe("image/webp-1200");
    expect(calls).toHaveLength(2);
  });

  it("is made once, then answered from the cache", async () => {
    const id = await store("image/jpeg");
    const { images, calls } = fakeImages();
    await get(`/media/${id}?w=1200${SAME}`, images);
    const again = await get(`/media/${id}?w=1200${SAME}`, images);
    expect(await body(again)).toBe("image/jpeg-1200");
    expect(calls).toHaveLength(1);
  });

  it("counts only the exact value 'same', so nobody can fill the cache with other values", async () => {
    const id = await store("image/png");
    const { images, calls } = fakeImages();
    await get(`/media/${id}?w=1200`, images);
    for (const other of ["SAME", "yes", "", "same,same", "1"]) {
      await get(`/media/${id}?w=1200&type=${other}`, images);
    }
    expect(calls).toHaveLength(1);
  });

  it("still only makes the allowed widths", async () => {
    const id = await store("image/png");
    const res = await get(`/media/${id}?w=999${SAME}`, fakeImages().images);
    expect(res.status).toBe(400);
  });

  it("sends the original for a short time when the copy cannot be made", async () => {
    const id = await store("image/png");
    const res = await get(`/media/${id}?w=1200${SAME}`, fakeImages(true).images);
    expect(res.status).toBe(200);
    expect(await body(res)).toBe("original-bytes");
    expect(res.headers.get("content-type")).toBe("image/png");
    expect(res.headers.get("cache-control")).toBe("public, max-age=60");
  });

  it("answers 404 when the saved file is not a picture type, and for a picture that is not there", async () => {
    const id = await store("text/html");
    expect((await get(`/media/${id}?w=1200${SAME}`, fakeImages().images)).status).toBe(404);
    expect(
      (await get(`/media/med_${"z".repeat(24)}?w=1200${SAME}`, fakeImages().images)).status,
    ).toBe(404);
  });
});
