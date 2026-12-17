import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { applyTheme, getStoredTheme, resolveTheme } from "./theme";

function fakeStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
  };
}

describe("theme", () => {
  const root = { dataset: {} as Record<string, string> };

  beforeEach(() => {
    root.dataset = {};
    vi.stubGlobal("document", { documentElement: root });
  });
  afterEach(() => vi.unstubAllGlobals());

  it("follows the device until the writer picks", () => {
    vi.stubGlobal("localStorage", fakeStorage());
    expect(getStoredTheme()).toBe("system");
  });

  it("reads a saved choice and ignores junk", () => {
    vi.stubGlobal("localStorage", fakeStorage({ "altpress-theme": "dark" }));
    expect(getStoredTheme()).toBe("dark");
    vi.stubGlobal("localStorage", fakeStorage({ "altpress-theme": "purple" }));
    expect(getStoredTheme()).toBe("system");
  });

  it("resolves system from the device setting", () => {
    vi.stubGlobal("window", { matchMedia: () => ({ matches: true }) });
    expect(resolveTheme("system")).toBe("dark");
    expect(resolveTheme("light")).toBe("light");
    vi.stubGlobal("window", { matchMedia: () => ({ matches: false }) });
    expect(resolveTheme("system")).toBe("light");
  });

  it("applies and saves the choice", () => {
    const storage = fakeStorage();
    vi.stubGlobal("localStorage", storage);
    applyTheme("dark");
    expect(root.dataset.theme).toBe("dark");
    expect(storage.getItem("altpress-theme")).toBe("dark");
  });

  it("still applies the choice when storage is refused", () => {
    vi.stubGlobal("localStorage", {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("blocked");
      },
    });
    applyTheme("light");
    expect(root.dataset.theme).toBe("light");
    expect(getStoredTheme()).toBe("system");
  });
});
