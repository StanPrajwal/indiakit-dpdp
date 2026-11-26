import { DPDPError } from "./errors";
import { addDays, toDate, toISO, type DateInput } from "./time";

/** Rights under Sections 11–14 of the DPDP Act. */
export type RightsRequestType =
  /** Section 11: summary of data and processing, and who it was shared with. */
  | "access"
  /** Section 12: correction, completion or updating. */
  | "correction"
  | "completion"
  | "updating"
  /** Section 12(3): erasure. */
  | "erasure"
  /** Section 14: nominate someone to act on death or incapacity. */
  | "nomination"
  /** Section 13: grievance redressal. */
  | "grievance";

export type RightsRequestStatus = "received" | "acknowledged" | "in-progress" | "fulfilled" | "rejected";

export interface RightsRequestEvent {
  status: RightsRequestStatus;
  at: string;
  note?: string;
}

export interface RightsRequest {
  id: string;
  type: RightsRequestType;
  principalId: string;
  status: RightsRequestStatus;
  receivedAt: string;
  /** Free-form details from the principal, e.g. which field to correct. */
  details?: string;
  history: readonly RightsRequestEvent[];
}

/**
 * Upper limit for responding, in days. Rule 14(3) of the DPDP Rules, 2025 requires a response
 * "within a reasonable period not exceeding ninety days", and the fiduciary must publish its
 * own period. MeitY's explainer applies the same 90-day cap to access, correction, updating
 * and erasure requests. Pass a shorter period if you publish one.
 */
export const DEFAULT_RESPONSE_DAYS = 90;

const TRANSITIONS: Record<RightsRequestStatus, readonly RightsRequestStatus[]> = {
  received: ["acknowledged", "in-progress", "fulfilled", "rejected"],
  acknowledged: ["in-progress", "fulfilled", "rejected"],
  "in-progress": ["fulfilled", "rejected"],
  fulfilled: [],
  rejected: [],
};

export interface CreateRequestInput {
  type: RightsRequestType;
  principalId: string;
  details?: string;
  id?: string;
  receivedAt?: DateInput;
}

export function createRequest(input: CreateRequestInput): RightsRequest {
  if (!input.principalId?.trim()) throw new DPDPError("INVALID_INPUT", "principalId is required.");
  if (!(input.type in RESPONSE_TYPES)) throw new DPDPError("INVALID_INPUT", `Unknown request type "${String(input.type)}".`);
  const at = toISO(input.receivedAt ?? new Date(), "receivedAt");
  const req: RightsRequest = {
    id: input.id ?? globalThis.crypto.randomUUID(),
    type: input.type,
    principalId: input.principalId,
    status: "received",
    receivedAt: at,
    history: [{ status: "received", at }],
  };
  if (input.details !== undefined) req.details = input.details;
  return req;
}

const RESPONSE_TYPES: Record<RightsRequestType, true> = {
  access: true,
  correction: true,
  completion: true,
  updating: true,
  erasure: true,
  nomination: true,
  grievance: true,
};

/** True if a request can move from `from` to `to`. */
export function canTransition(from: RightsRequestStatus, to: RightsRequestStatus): boolean {
  return TRANSITIONS[from].includes(to);
}

/**
 * Moves a request to a new status. Throws `INVALID_TRANSITION` for moves the state machine
 * does not allow (e.g. reopening a fulfilled request). A rejection must give a reason.
 */
export function transition(
  request: RightsRequest,
  to: RightsRequestStatus,
  options: { at?: DateInput; note?: string } = {},
): RightsRequest {
  if (!canTransition(request.status, to)) {
    throw new DPDPError("INVALID_TRANSITION", `Cannot move request ${request.id} from ${request.status} to ${to}.`);
  }
  if (to === "rejected" && !options.note?.trim()) {
    throw new DPDPError("INVALID_INPUT", "A rejected request needs a reason in `note`.");
  }
  const at = toISO(options.at ?? new Date(), "at");
  const event: RightsRequestEvent = { status: to, at };
  if (options.note !== undefined) event.note = options.note;
  return { ...request, status: to, history: [...request.history, event] };
}

/** Deadline to respond: `days` (default {@link DEFAULT_RESPONSE_DAYS}) after receipt. */
export function responseDeadline(request: RightsRequest, days: number = DEFAULT_RESPONSE_DAYS): Date {
  return addDays(request.receivedAt, days);
}

/** True if the request is still open after its deadline. */
export function isOverdue(request: RightsRequest, at: DateInput = new Date(), days?: number): boolean {
  if (request.status === "fulfilled" || request.status === "rejected") return false;
  return toDate(at, "at") > responseDeadline(request, days);
}
