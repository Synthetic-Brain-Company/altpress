import { call } from "./settings-api";

export type TeamRole = "editor" | "author";

export interface TeamMember {
  id: string;
  name: string;
  email: string;
  role: "owner" | TeamRole;
  createdAt: string;
}

export interface NewTeamMember {
  name: string;
  email: string;
  role: TeamRole;
}

export const teamApi = {
  list: async () => (await call<{ data: TeamMember[] }>("", {}, "/api/v1/team")).data,
  add: (input: NewTeamMember) =>
    call<TeamMember>("", { method: "POST", body: JSON.stringify(input) }, "/api/v1/team"),
  changeRole: (id: string, role: TeamRole) =>
    call<TeamMember>(
      `/${encodeURIComponent(id)}`,
      { method: "PATCH", body: JSON.stringify({ role }) },
      "/api/v1/team",
    ),
  remove: (id: string) =>
    call<void>(`/${encodeURIComponent(id)}`, { method: "DELETE" }, "/api/v1/team"),
};

/** Plain words for each role, as the Owner sees them. */
export const ROLES: { id: TeamRole; label: string; detail: string }[] = [
  { id: "editor", label: "Editor", detail: "Edits and publishes any post." },
  { id: "author", label: "Author", detail: "Writes their own posts." },
];

export function roleLabel(role: TeamMember["role"]): string {
  return role === "owner" ? "Owner" : (ROLES.find((item) => item.id === role)?.label ?? role);
}

/** A name as typed: spaces trimmed and collapsed. The server cleans it the same way. */
export function cleanName(typed: string): string {
  return typed.trim().replace(/\s+/g, " ");
}

/** True when the form can be sent: a name and something that looks like an address. */
export function canAdd(name: string, email: string): boolean {
  return cleanName(name) !== "" && /^[^\s@]+@[^\s@.]+(\.[^\s@.]+)+$/.test(email.trim());
}
