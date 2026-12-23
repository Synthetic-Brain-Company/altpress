import { recordClick } from "@altpress/core";
import { createDb, eq, issues } from "@altpress/db";
import { Hono } from "hono";
import { looksLikeMachine } from "./click-filter";

const ISSUE_ID = /^[0-9A-Za-z_]{1,64}$/;
const POSITION = /^[1-9][0-9]{0,3}$/;

/**
 * `GET /e/c/{issue}/{n}`: the address every web link of a sent email goes through (D-091). It
 * counts the click for the issue and sends the reader on to the address the writer linked. It
 * knows no reader: it reads the browser name and the network number to tell a machine from a
 * person, and it keeps no address, no time and no cookie.
 *
 * The place to go is read from our own table, never from the request, so this can never send a
 * reader to an address the writer did not link.
 */
export function clickRoutes() {
  const app = new Hono<{ Bindings: Env }>();

  app.get("/e/c/:issueId/:position", async (c) => {
    const { issueId, position } = c.req.param();
    const notFound = () =>
      c.text("This link is not in our records. Open the email again, or visit the site.", 404);
    if (!ISSUE_ID.test(issueId) || !POSITION.test(position)) return notFound();

    const db = createDb(c.env.DB);
    const [issue] = await db
      .select({ sentAt: issues.sentAt })
      .from(issues)
      .where(eq(issues.id, issueId))
      .limit(1);
    if (!issue) return notFound();

    const asn = c.req.raw.cf?.asn;
    const machine = looksLikeMachine({
      method: c.req.method,
      userAgent: c.req.header("user-agent") ?? null,
      network: typeof asn === "number" ? asn : null,
      sentAt: issue.sentAt,
      now: new Date(),
    });
    const url = await recordClick(db, issueId, Number(position), machine);
    if (!url) return notFound();

    return new Response(null, {
      status: 302,
      headers: {
        location: url,
        "cache-control": "no-store",
        "referrer-policy": "no-referrer",
        "x-robots-tag": "noindex",
      },
    });
  });

  return app;
}
