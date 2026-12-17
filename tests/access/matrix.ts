// Every route and MCP tool, with who may call it. Phase 1 adds rows as it adds routes.
// A new route or tool must be added here, or `pnpm test:access` fails.
export type Caller = "owner" | "editor" | "author" | "agentKey" | "anonymous";

export interface AccessRow {
  /** Route like "POST /api/v1/posts", or MCP tool like "mcp:create_draft". */
  target: string;
  /** Callers that are allowed. Everyone else must get a refusal. */
  allowed: Caller[];
}

export const ACCESS_MATRIX: AccessRow[] = [
  // Settings and agent keys: the owner only. No agent key, whatever its scopes.
  { target: "GET /api/v1/settings", allowed: ["owner"] },
  { target: "PATCH /api/v1/settings", allowed: ["owner"] },
  { target: "PUT /api/v1/settings/email/resend-key", allowed: ["owner"] },
  { target: "GET /api/v1/settings/email/segments", allowed: ["owner"] },
  { target: "GET /api/v1/settings/email/domains", allowed: ["owner"] },
  { target: "GET /api/v1/keys", allowed: ["owner"] },
  { target: "POST /api/v1/keys", allowed: ["owner"] },
  { target: "DELETE /api/v1/keys/{id}", allowed: ["owner"] },
];
