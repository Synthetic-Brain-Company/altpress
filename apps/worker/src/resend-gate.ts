import { DurableObject } from "cloudflare:workers";

// Resend allows 10 requests a second per account. One slot every 110 ms stays under that.
const SLOT_MS = 110;
const ALLOWED_HOST = "api.resend.com";

export interface GateParts {
  fetch: (request: Request) => Promise<Response>;
  now: () => number;
  sleep: (ms: number) => Promise<void>;
}

/**
 * The logic of the gate. It spaces calls and sends them only to Resend.
 * Kept apart from the Durable Object class so a test can run it with a fake clock.
 */
export function createGate(parts: GateParts) {
  let nextSlot = 0;
  return async function forward(request: Request): Promise<Response> {
    const url = new URL(request.url);
    // The gate holds the owner's key in a header, so it refuses to send it anywhere but Resend.
    if (url.protocol !== "https:" || url.hostname !== ALLOWED_HOST || url.port !== "") {
      return Response.json({ error: { code: "invalid_input" } }, { status: 400 });
    }
    // Take the slot before waiting. Two calls at once then get two different slots.
    const now = parts.now();
    const start = Math.max(now, nextSlot);
    nextSlot = start + SLOT_MS;
    if (start > now) await parts.sleep(start - now);
    return parts.fetch(request);
  };
}

/** Every call to Resend goes through here (CLAUDE.md > Architecture invariants). */
export class ResendGate extends DurableObject<Env> {
  private readonly forward = createGate({
    fetch: (request) => fetch(request),
    now: () => Date.now(),
    sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  });

  override fetch(request: Request): Promise<Response> {
    return this.forward(request);
  }
}

/** A `fetch` that goes through the one gate of this site. Pass it to the Resend clients. */
export function gateFetch(gate: DurableObjectStub): typeof fetch {
  return ((input: string | URL | Request, init?: RequestInit) =>
    gate.fetch(new Request(input, init))) as typeof fetch;
}
