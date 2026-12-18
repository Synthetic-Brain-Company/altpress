/** Codes follow docs/API.md > Errors. The API layer turns each one into an HTTP status. */
export type CoreErrorCode = "invalid_input" | "not_allowed" | "not_found" | "conflict";

/** A refusal that a caller can show to a person. `field` names the input that failed. */
export class CoreError extends Error {
  readonly code: CoreErrorCode;
  readonly field: string | null;

  constructor(code: CoreErrorCode, message: string, field: string | null = null) {
    super(message);
    this.name = "CoreError";
    this.code = code;
    this.field = field;
  }
}
