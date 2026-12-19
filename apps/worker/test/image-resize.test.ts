import { env } from "cloudflare:test";
import { IMAGE_WIDTHS } from "@altpress/editor";
import { beforeEach, describe, expect, it } from "vitest";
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
          return { response: () => new Response(`webp-${call.width}`) };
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

beforeEach(() => {
  counter += 0;
});

describe("a smaller copy of a picture", () => {
  it("is made with the Images binding, never bigger than the original, as WebP", async () => {
    const id = await store();
    const { images, calls } = fakeImages();
    const res = await get(`/media/${id}?w=800`, images);
    expect(res.status).toBe(200);
    expect(await body(res)).toBe("webp-800");
    expect(calls).toEqual([{ width: 800, fit: "scale-down", format: "image/webp" }]);
    expect(res.headers.get("content-type")).toBe("image/webp");
  });

  it("is kept by the browser for a year and cannot run anything", async () => {
    const id = await store();
    const res = await get(`/media/${id}?w=400`, fakeImages().images);
    expect(res.headers.get("cache-control")).toBe("public, max-age=31536000, immutable");
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");
    expect(res.headers.get("content-security-policy")).toContain("sandbox");
  });

  it("leaves the original as it was", async () => {
    const id = await store();
    await get(`/media/${id}?w=800`, fakeImages().images);
    const original = await get(`/media/${id}`);
    expect(await body(original)).toBe("original-bytes");
    expect(original.headers.get("content-type")).toBe("image/png");
    expect(await (await env.BUCKET.get(`media/${id}`))?.text()).toBe("original-bytes");
  });

  it("is made once, then answered from the cache", async () => {
    const id = await store();
    const { images, calls } = fakeImages();
    await get(`/media/${id}?w=800`, images);
    const again = await get(`/media/${id}?w=800`, images);
    expect(await body(again)).toBe("webp-800");
    expect(calls).toHaveLength(1);
  });

  it("is kept for each width apart", async () => {
    const id = await store();
    const { images, calls } = fakeImages();
    const small = await get(`/media/${id}?w=400`, images);
    const big = await get(`/media/${id}?w=1200`, images);
    expect(await body(small)).toBe("webp-400");
    expect(await body(big)).toBe("webp-1200");
    expect(calls).toHaveLength(2);
  });

  it("is kept for each picture apart", async () => {
    const [one, two] = [await store(), await store()];
    const { images, calls } = fakeImages();
    await get(`/media/${one}?w=800`, images);
    await get(`/media/${two}?w=800`, images);
    expect(calls).toHaveLength(2);
  });

  it("ignores other things in the query, so nobody can fill the cache with copies", async () => {
    const id = await store();
    const { images, calls } = fakeImages();
    await get(`/media/${id}?w=800`, images);
    await get(`/media/${id}?w=800&junk=1`, images);
    await get(`/media/${id}?junk=2&w=800`, images);
    expect(calls).toHaveLength(1);
  });

  it("can be asked for in each allowed width", async () => {
    const id = await store();
    const { images } = fakeImages();
    for (const width of IMAGE_WIDTHS) {
      const res = await get(`/media/${id}?w=${width}`, images);
      expect(await body(res), String(width)).toBe(`webp-${width}`);
    }
  });
});

describe("a width that is not allowed", () => {
  it.each(["", "0", "300", "801", "1600abc", "-400", "1e3", "400.0", " 400", "99999", "x"])(
    "is refused: %j",
    async (width) => {
      const id = await store();
      const { images, calls } = fakeImages();
      const res = await get(`/media/${id}?w=${encodeURIComponent(width)}`, images);
      expect(res.status).toBe(400);
      expect(await body(res)).toContain("400, 800, 1200, 1600");
      expect(calls).toHaveLength(0);
    },
  );
});

describe("a picture that cannot be resized", () => {
  it("is not found when there is no such picture", async () => {
    const { images, calls } = fakeImages();
    expect((await get(`/media/${newId()}?w=800`, images)).status).toBe(404);
    expect(calls).toHaveLength(0);
  });

  it("is not found when the address is not a picture ID", async () => {
    const { images, calls } = fakeImages();
    for (const bad of ["med_short", "secret.txt", "..%2F..%2Fsecret"]) {
      expect((await get(`/media/${bad}?w=800`, images)).status, bad).toBe(404);
    }
    expect(calls).toHaveLength(0);
  });

  it("is not found when the stored file is not one of the picture types", async () => {
    const id = await store("text/html");
    const { images, calls } = fakeImages();
    expect((await get(`/media/${id}?w=800`, images)).status).toBe(404);
    expect(calls).toHaveLength(0);
  });
});

describe("when the Images binding does not work", () => {
  it("sends the original for a short time and keeps nothing, so the next try can work", async () => {
    const id = await store();
    const broken = await get(`/media/${id}?w=800`, fakeImages(true).images);
    expect(broken.status).toBe(200);
    expect(await body(broken)).toBe("original-bytes");
    expect(broken.headers.get("content-type")).toBe("image/png");
    expect(broken.headers.get("cache-control")).toBe("public, max-age=60");
    expect(broken.headers.get("x-content-type-options")).toBe("nosniff");
    expect(broken.headers.get("content-security-policy")).toBe("default-src 'none'; sandbox");
    const working = await get(`/media/${id}?w=800`, fakeImages().images);
    expect(working.status).toBe(200);
    expect(working.headers.get("content-type")).toBe("image/webp");
    expect(await body(working)).toBe("webp-800");
  });

  it("sends the original when the site has no Images binding", async () => {
    const id = await store();
    const res = await get(`/media/${id}?w=800`);
    expect(res.status).toBe(200);
    expect(await body(res)).toBe("original-bytes");
  });

  it("answers 502 only when the original is gone too", async () => {
    const id = await store();
    const vanishing = {
      input() {
        const chain = {
          transform: () => chain,
          async output() {
            await env.BUCKET.delete(`media/${id}`);
            throw new Error("the Images service is down");
          },
        };
        return chain;
      },
    } as unknown as ImagesBinding;
    expect((await get(`/media/${id}?w=800`, vanishing)).status).toBe(502);
  });

  it("answers 502 when the storage fails on the second read", async () => {
    const id = await store();
    let reads = 0;
    const bucket = {
      get: async (key: string) => {
        reads += 1;
        if (reads > 1) throw new Error("storage is down");
        return env.BUCKET.get(key);
      },
    };
    const res = await createApp().request(`${BASE_URL}/media/${id}?w=800`, {}, {
      ...env,
      BUCKET: bucket,
      IMAGES: fakeImages(true).images,
    } as unknown as Env);
    expect(res.status).toBe(502);
  });
});
