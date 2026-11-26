export type DPDPErrorCode =
  | "INVALID_DATE"
  | "INVALID_INPUT"
  | "INVALID_NOTICE"
  | "UNKNOWN_PURPOSE"
  | "INVALID_TRANSITION"
  | "FUTURE_DATE";

/** Thrown for invalid input. `code` is stable and safe to branch on. */
export class DPDPError extends Error {
  readonly code: DPDPErrorCode;
  /** Extra detail, e.g. the list of notice issues for `INVALID_NOTICE`. */
  readonly details?: unknown;

  constructor(code: DPDPErrorCode, message: string, details?: unknown) {
    super(message);
    this.name = "DPDPError";
    this.code = code;
    this.details = details;
  }
}
