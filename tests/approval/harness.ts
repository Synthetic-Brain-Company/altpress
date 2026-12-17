// Actions that must always wait for a person (CLAUDE.md > Hard rules 2).
// Each approval test runs once per action in this list.
export const GATED_ACTIONS = [
  "publish-or-change-live-post",
  "send-issue",
  "create-resend-segments-topics-or-broadcasts",
  "load-contacts",
  "delete-data",
  "merge-data",
] as const;

export type GatedAction = (typeof GATED_ACTIONS)[number];
