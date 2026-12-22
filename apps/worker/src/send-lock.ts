import { DurableObject } from "cloudflare:workers";

/**
 * Where one issue is in its send. It only moves forward:
 * `new` (nothing made) → `created` (the Resend broadcast exists) → `sending` (the send was asked
 * for) → `sent`. It holds no Resend ID and no text, only this word.
 */
export type LockPhase = "new" | "created" | "sending" | "sent";

/** The answer to "may I send?". `unsure` means an earlier try began to send and we do not know how it ended. */
export type Begin = "go" | "unsure" | "done";

export interface LockStorage {
  get(key: string): Promise<unknown>;
  put(key: string, value: unknown): Promise<void>;
}

const KEY = "phase";

/**
 * The logic of the lock, apart from the Durable Object class so a test can run it with plain storage.
 * A Durable Object runs one call at a time, so two runs asking at once get two different answers:
 * only the first one is told `go`.
 */
export function createSendLock(storage: LockStorage) {
  async function phase(): Promise<LockPhase> {
    const value = await storage.get(KEY);
    return value === "created" || value === "sending" || value === "sent" ? value : "new";
  }
  return {
    phase,
    /** The broadcast exists. Does nothing once the send has begun. */
    async created(): Promise<void> {
      if ((await phase()) === "new") await storage.put(KEY, "created");
    },
    /** Asks leave to send. Only the first ask after `created` gets `go`. */
    async begin(): Promise<Begin> {
      const now = await phase();
      if (now === "sent") return "done";
      if (now === "sending") return "unsure";
      if (now === "new") throw new Error("The broadcast was not made before the send began.");
      await storage.put(KEY, "sending");
      return "go";
    },
    async sent(): Promise<void> {
      await storage.put(KEY, "sent");
    },
  };
}

/** One per issue (docs/ARCHITECTURE.md > Durable Objects). It is why an issue goes out once. */
export class SendLock extends DurableObject<Env> {
  private readonly lock = createSendLock({
    get: (key) => this.ctx.storage.get(key),
    put: (key, value) => this.ctx.storage.put(key, value),
  });

  phase() {
    return this.lock.phase();
  }
  created() {
    return this.lock.created();
  }
  begin() {
    return this.lock.begin();
  }
  sent() {
    return this.lock.sent();
  }
}
