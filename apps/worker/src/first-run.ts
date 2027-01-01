import { installSamples } from "@altpress/core";
import { createDb } from "@altpress/db";

type Fetcher = (request: Request, env: Env, ctx: ExecutionContext) => Response | Promise<Response>;

/** While the owner account is not made yet, look again at most this often. */
const WAITING_RECHECK_MS = 10_000;

/**
 * The first run of a new site (D-151). Setup saves a flag that asks for sample content. The first
 * request that reaches the Worker installs the samples, so the writer who opens their site straight
 * after setup already sees posts. Each Worker checks the flag once (one small read) and then not
 * again. Two requests at once cannot both install: `installSamples` uses the flag up first.
 *
 * A failure is logged without details and never breaks the page. The flag is put back, and the next
 * Worker tries again. An update never saves the flag, so this never adds samples to an old site.
 */
export function withSamples(
  next: Fetcher,
  install: (env: Env) => Promise<"installed" | "skipped" | "waiting"> = (env) =>
    installSamples(createDb(env.DB), env.BUCKET),
  clock: () => number = Date.now,
): Fetcher {
  let settled = false;
  let waitingSince = Number.NEGATIVE_INFINITY;
  return async (request, env, ctx) => {
    if (!settled && clock() - waitingSince >= WAITING_RECHECK_MS) {
      try {
        const result = await install(env);
        if (result === "waiting") waitingSince = clock();
        else settled = true;
      } catch {
        console.error("The sample content could not be installed. It is tried again later.");
        settled = true;
      }
    }
    return next(request, env, ctx);
  };
}
