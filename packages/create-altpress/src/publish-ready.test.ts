import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// The package goes to the public package registry (D-152). Nothing in it may need the rest of
// this repo.
const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")) as {
  name: string;
  private?: boolean;
  license: string;
  bin: Record<string, string>;
  files: string[];
  exports: Record<string, string>;
  dependencies?: Record<string, string>;
  scripts: Record<string, string>;
  publishConfig?: { access?: string };
  engines?: { node?: string };
  repository?: { url?: string };
};

describe("the create-altpress package", () => {
  it("is public, with a name, a licence, a command and a node version", () => {
    expect(pkg.name).toBe("create-altpress");
    expect(pkg.private).toBeUndefined();
    expect(pkg.publishConfig?.access).toBe("public");
    expect(pkg.license).toBe("AGPL-3.0-only");
    expect(pkg.bin).toEqual({ "create-altpress": "./dist/cli.js" });
    expect(pkg.engines?.node).toBe(">=22");
    expect(pkg.repository?.url).toContain("Synthetic-Brain-Company/altpress");
  });

  it("ships only the built files, and points at them", () => {
    expect(pkg.files).toEqual(["dist"]);
    for (const path of Object.values(pkg.exports)) expect(path.startsWith("./dist/")).toBe(true);
  });

  it("builds itself before it is packed, because the publish step does not build", () => {
    expect(pkg.scripts.prepack).toBe("pnpm build");
  });

  it("depends on no other package, so a fresh install has nothing more to fetch", () => {
    expect(pkg.dependencies ?? {}).toEqual({});
  });

  it("imports only its own files and node: modules", () => {
    const dir = new URL("./", import.meta.url);
    const sources = readdirSync(dir).filter((n) => n.endsWith(".ts") && !n.endsWith(".test.ts"));
    expect(sources.length).toBeGreaterThan(10);
    for (const name of sources) {
      const text = readFileSync(new URL(name, dir), "utf8");
      // Only real import and export lines. A config file written as text is not an import.
      for (const match of text.matchAll(/^(?:import|export)\b[^;"`]*?\bfrom\s+"([^"]+)"/gm)) {
        const from = match[1] ?? "";
        expect(from.startsWith("./") || from.startsWith("node:"), `${name} imports "${from}"`).toBe(
          true,
        );
      }
    }
  });
});
