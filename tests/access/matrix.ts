// Every route and MCP tool, with who may call it. Empty until Phase 1 adds routes.
// A new route or tool must be added here, or `pnpm test:access` fails.
export type Caller = "owner" | "editor" | "author" | "agentKey" | "anonymous";

export interface AccessRow {
  /** Route like "POST /api/v1/posts", or MCP tool like "mcp:create_draft". */
  target: string;
  /** Callers that are allowed. Everyone else must get a refusal. */
  allowed: Caller[];
}

export const ACCESS_MATRIX: AccessRow[] = [];
