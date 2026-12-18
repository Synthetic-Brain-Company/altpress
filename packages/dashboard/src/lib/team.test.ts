import { afterEach, describe, expect, it, vi } from "vitest";
import { canAdd, cleanName, ROLES, roleLabel, teamApi } from "./team";

afterEach(() => vi.unstubAllGlobals());

function fake(answer: unknown, status = 200) {
  const calls: { url: string; init: RequestInit }[] = [];
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    return new Response(status === 204 ? null : JSON.stringify(answer), {
      status,
      headers: { "content-type": "application/json" },
    });
  });
  return calls;
}

describe("the team form", () => {
  it("cleans a name the way the server does", () => {
    expect(cleanName("  Asha   Rao ")).toBe("Asha Rao");
    expect(cleanName("   ")).toBe("");
  });

  it("needs a name and an address that looks right", () => {
    expect(canAdd("Asha", "asha@example.com")).toBe(true);
    expect(canAdd(" Asha ", " asha@example.com ")).toBe(true);
    for (const [name, email] of [
      ["", "asha@example.com"],
      ["  ", "asha@example.com"],
      ["Asha", ""],
      ["Asha", "asha"],
      ["Asha", "asha@example"],
      ["Asha", "a sha@example.com"],
    ]) {
      expect(canAdd(name ?? "", email ?? ""), `${name} / ${email}`).toBe(false);
    }
  });

  it("names the roles in plain words, and never offers the Owner role", () => {
    expect(ROLES.map((role) => role.id)).toEqual(["editor", "author"]);
    expect(roleLabel("owner")).toBe("Owner");
    expect(roleLabel("editor")).toBe("Editor");
    expect(roleLabel("author")).toBe("Author");
  });
});

describe("the team calls", () => {
  it("lists from /api/v1/team", async () => {
    const calls = fake({ data: [] });
    expect(await teamApi.list()).toEqual([]);
    expect(calls[0]?.url).toBe("/api/v1/team");
  });

  it("adds with POST and the three fields", async () => {
    const calls = fake({ id: "usr_a" });
    await teamApi.add({ name: "Asha", email: "asha@example.com", role: "editor" });
    expect(calls[0]?.url).toBe("/api/v1/team");
    expect(calls[0]?.init.method).toBe("POST");
    expect(JSON.parse(String(calls[0]?.init.body))).toEqual({
      name: "Asha",
      email: "asha@example.com",
      role: "editor",
    });
  });

  it("changes a role with PATCH and removes with DELETE, with the ID made safe", async () => {
    const calls = fake({ id: "usr_a" });
    await teamApi.changeRole("usr_a/../x", "author");
    expect(calls[0]?.url).toBe("/api/v1/team/usr_a%2F..%2Fx");
    expect(calls[0]?.init.method).toBe("PATCH");
    expect(JSON.parse(String(calls[0]?.init.body))).toEqual({ role: "author" });
    const gone = fake(null, 204);
    await teamApi.remove("usr_a");
    expect(gone[0]?.url).toBe("/api/v1/team/usr_a");
    expect(gone[0]?.init.method).toBe("DELETE");
  });
});
