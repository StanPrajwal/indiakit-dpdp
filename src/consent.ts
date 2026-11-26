import { DPDPError } from "./errors";
import type { NoticeLanguage } from "./notice";
import { toDate, toISO, type DateInput } from "./time";

/** How the Data Principal gave consent. Section 6(1) requires a clear affirmative action. */
export type ConsentMethod = "checkbox" | "button" | "otp" | "signature" | "consent-manager" | "other";

export interface PurposeConsent {
  purposeId: string;
  /** ISO timestamp. */
  grantedAt: string;
  /** ISO timestamp, present once withdrawn. */
  withdrawnAt?: string;
}

/**
 * One Data Principal's consent, tracked per purpose. Records are immutable:
 * every function here returns a new record.
 */
export interface ConsentRecord {
  id: string;
  principalId: string;
  /** Version of the notice shown when consent was (last) given. */
  noticeVersion: string;
  language: NoticeLanguage;
  method: ConsentMethod;
  /** Registered Consent Manager, if consent came through one. */
  consentManagerId?: string;
  purposes: readonly PurposeConsent[];
  createdAt: string;
  updatedAt: string;
}

export interface CreateConsentInput {
  principalId: string;
  purposeIds: readonly string[];
  noticeVersion: string;
  method: ConsentMethod;
  language?: NoticeLanguage;
  consentManagerId?: string;
  /** Default: a random UUID. */
  id?: string;
  /** Default: now. */
  at?: DateInput;
}

function requireText(value: unknown, field: string): string {
  if (typeof value !== "string" || value.trim() === "") {
    throw new DPDPError("INVALID_INPUT", `${field} is required.`);
  }
  return value;
}

function uuid(): string {
  return globalThis.crypto.randomUUID();
}

/** Records consent for one or more purposes. Consent must be specific, so at least one purpose is required. */
export function createConsent(input: CreateConsentInput): ConsentRecord {
  requireText(input.principalId, "principalId");
  requireText(input.noticeVersion, "noticeVersion");
  if (!input.purposeIds || input.purposeIds.length === 0) {
    throw new DPDPError("INVALID_INPUT", "Consent needs at least one purposeId.");
  }
  const at = toISO(input.at ?? new Date(), "at");
  const unique = [...new Set(input.purposeIds.map((id) => requireText(id, "purposeId")))];
  const record: ConsentRecord = {
    id: input.id ?? uuid(),
    principalId: input.principalId,
    noticeVersion: input.noticeVersion,
    language: input.language ?? "en",
    method: input.method,
    purposes: unique.map((purposeId) => ({ purposeId, grantedAt: at })),
    createdAt: at,
    updatedAt: at,
  };
  if (input.consentManagerId !== undefined) record.consentManagerId = input.consentManagerId;
  return record;
}

export interface GrantOptions {
  at?: DateInput;
  /** Set when the grant follows a new notice version. */
  noticeVersion?: string;
}

/**
 * Adds purposes, or re-grants ones that were withdrawn. Purposes that are already
 * active keep their original `grantedAt`.
 */
export function grantPurposes(record: ConsentRecord, purposeIds: readonly string[], options: GrantOptions = {}): ConsentRecord {
  const at = toISO(options.at ?? new Date(), "at");
  const purposes = record.purposes.filter((p) => !(purposeIds.includes(p.purposeId) && p.withdrawnAt));
  for (const id of new Set(purposeIds)) {
    requireText(id, "purposeId");
    if (!purposes.some((p) => p.purposeId === id)) purposes.push({ purposeId: id, grantedAt: at });
  }
  return { ...record, purposes, noticeVersion: options.noticeVersion ?? record.noticeVersion, updatedAt: at };
}

export interface WithdrawOptions {
  /** Purposes to withdraw. Default: every active purpose. */
  purposeIds?: readonly string[];
  at?: DateInput;
}

/**
 * Withdraws consent (Section 6(4)). Throws `UNKNOWN_PURPOSE` for an id that was never granted.
 * Already-withdrawn purposes keep their first `withdrawnAt`.
 */
export function withdrawConsent(record: ConsentRecord, options: WithdrawOptions = {}): ConsentRecord {
  const at = toISO(options.at ?? new Date(), "at");
  const targets = options.purposeIds ?? record.purposes.map((p) => p.purposeId);
  for (const id of targets) {
    if (!record.purposes.some((p) => p.purposeId === id)) {
      throw new DPDPError("UNKNOWN_PURPOSE", `Purpose "${id}" is not in consent record ${record.id}.`);
    }
  }
  const purposes = record.purposes.map((p) =>
    targets.includes(p.purposeId) && !p.withdrawnAt ? { ...p, withdrawnAt: at } : p,
  );
  return { ...record, purposes, updatedAt: at };
}

/** True if consent for `purposeId` was granted on or before `at` and not withdrawn by then. */
export function isConsentValid(record: ConsentRecord, purposeId: string, at: DateInput = new Date()): boolean {
  const t = toDate(at, "at").getTime();
  return record.purposes.some(
    (p) =>
      p.purposeId === purposeId &&
      Date.parse(p.grantedAt) <= t &&
      (p.withdrawnAt === undefined || Date.parse(p.withdrawnAt) > t),
  );
}

/** Purpose ids with valid consent at `at`. */
export function activePurposes(record: ConsentRecord, at: DateInput = new Date()): string[] {
  return record.purposes.filter((p) => isConsentValid(record, p.purposeId, at)).map((p) => p.purposeId);
}

/** Storage adapter. Implement it over your own database. */
export interface ConsentStore {
  get(principalId: string): Promise<ConsentRecord | null>;
  put(record: ConsentRecord): Promise<void>;
}

/** In-memory {@link ConsentStore} for tests and prototypes. */
export class MemoryConsentStore implements ConsentStore {
  private readonly records = new Map<string, ConsentRecord>();

  async get(principalId: string): Promise<ConsentRecord | null> {
    return this.records.get(principalId) ?? null;
  }

  async put(record: ConsentRecord): Promise<void> {
    this.records.set(record.principalId, record);
  }
}
