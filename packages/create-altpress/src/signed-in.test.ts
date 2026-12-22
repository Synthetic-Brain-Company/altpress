import { describe, expect, it } from "vitest";
import { isSignedIn } from "./setup.ts";

const answer = (stdout: string, code = 0) => ({ code, stdout, stderr: "" });

describe("isSignedIn", () => {
  it("is true only for a signed-in answer with a working token", () => {
    expect(isSignedIn(answer('{"authenticated":true,"tokenValid":true}'))).toBe(true);
    expect(isSignedIn(answer('{"authenticated":true}'))).toBe(true);
    expect(isSignedIn(answer('banner line\n{"authenticated":true}\n'))).toBe(true);
  });

  it("is false when the command fails, says nobody is signed in, or the token is bad", () => {
    expect(isSignedIn(answer('{"authenticated":true}', 1))).toBe(false);
    expect(isSignedIn(answer('{"authenticated":false}'))).toBe(false);
    expect(isSignedIn(answer('{"authenticated":true,"tokenValid":false}'))).toBe(false);
  });

  it("is false when the answer is empty, not JSON, or not an object", () => {
    expect(isSignedIn(answer(""))).toBe(false);
    expect(isSignedIn(answer("Not signed in"))).toBe(false);
    expect(isSignedIn(answer("{broken"))).toBe(false);
    expect(isSignedIn(answer("[1]"))).toBe(false);
    expect(isSignedIn(answer('{"email":"a"}'))).toBe(false);
  });
});
