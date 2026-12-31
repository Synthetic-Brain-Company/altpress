// The bindings of the Worker, as declared in cloudflare.config.ts.
// Secrets are set by the setup command or by CI, never in code. See apps/worker/.dev.vars.example.
declare namespace Cloudflare {
  interface Env {
    ENV: string;
    DB: D1Database;
    KV: KVNamespace;
    /** Where the OAuth library keeps tokens and grants for connected apps (Claude, ChatGPT). */
    OAUTH_KV: KVNamespace;
    BUCKET: R2Bucket;
    /** Makes the smaller copies of pictures for the reader site (`/media/{id}?w=800`). */
    IMAGES: ImagesBinding;
    /** Workers AI, for the helper agents. It needs no key. Every call goes through `runModel` (D-111). */
    AI: Ai;
    /** Counts searches for each reader (by a daily hash, never the IP). The limit is set in the config. */
    SEARCH_LIMITER: RateLimit;
    /** Counts sign-up form posts for each reader (by a daily hash, never the IP). The limit is set in the config. */
    SUBSCRIBE_LIMITER: RateLimit;
    /** Counts sign-in emails for each IP address and email address together (by a hash, never in plain form). The limit is set in the config. */
    SIGNIN_LIMITER: RateLimit;
    /** The public address of this site, for example https://example.com. Sign-in links use it. */
    SITE_URL: string;
    MASTER_KEY: string;
    FINGERPRINT_KEY: string;
    BETTER_AUTH_SECRET: string;
  }
}

// The Durable Object classes this Worker exports, so `ctx.exports` is typed.
declare namespace Cloudflare {
  interface Exports {
    ResendGate: DurableObjectNamespace<import("./resend-gate").ResendGate>;
    SendLock: DurableObjectNamespace<import("./send-lock").SendLock>;
    PublishWorkflow: Workflow<import("./publish-workflow").PublishParams>;
    SendIssue: Workflow<import("./send-workflow").SendParams>;
    SendInvites: Workflow<import("./invites-workflow").InviteRunParams>;
  }
}

interface Env extends Cloudflare.Env {}
