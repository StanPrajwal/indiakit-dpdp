import { DPDPError } from "./errors";
import { addDays, addHours, addYears, toDate, type DateInput } from "./time";

/** Clauses (a) to (i) of Section 7: processing allowed without consent ("certain legitimate uses"). */
export type LegitimateUseClause = "7a" | "7b" | "7c" | "7d" | "7e" | "7f" | "7g" | "7h" | "7i";

const LEGITIMATE_USE_CLAUSES: readonly LegitimateUseClause[] = ["7a", "7b", "7c", "7d", "7e", "7f", "7g", "7h", "7i"];

/** How long data for a purpose may be kept. */
export type RetentionRule =
  /** Erase a fixed number of days after collection. */
  | { kind: "fixed"; days: number }
  /**
   * Erase after a period of inactivity, with advance notice. This is the shape of the
   * Third Schedule to the DPDP Rules, 2025.
   */
  | { kind: "inactivity"; years: number; noticeHours?: number }
  /** Keep while consent lasts; erase once withdrawn (Section 8(7)). */
  | { kind: "until-withdrawn" };

export interface PurposeDefinition {
  id: string;
  description: string;
  basis: "consent" | "legitimate-use";
  /** Required when `basis` is `"legitimate-use"`. */
  legitimateUse?: LegitimateUseClause;
  retention: RetentionRule;
}

/** Validates a purpose definition and returns a frozen copy. */
export function definePurpose(def: PurposeDefinition): PurposeDefinition {
  if (!def.id?.trim()) throw new DPDPError("INVALID_INPUT", "Purpose id is required.");
  if (!def.description?.trim()) throw new DPDPError("INVALID_INPUT", `Purpose "${def.id}" needs a description.`);
  if (def.basis === "legitimate-use") {
    if (!def.legitimateUse || !LEGITIMATE_USE_CLAUSES.includes(def.legitimateUse)) {
      throw new DPDPError("INVALID_INPUT", `Purpose "${def.id}" uses legitimate-use basis but names no Section 7 clause.`);
    }
  } else if (def.legitimateUse !== undefined) {
    throw new DPDPError("INVALID_INPUT", `Purpose "${def.id}" is consent-based but names a legitimate-use clause.`);
  }
  const r = def.retention;
  if (r.kind === "fixed" && !(r.days > 0)) throw new DPDPError("INVALID_INPUT", "Fixed retention needs days > 0.");
  if (r.kind === "inactivity" && !(r.years > 0)) throw new DPDPError("INVALID_INPUT", "Inactivity retention needs years > 0.");
  return Object.freeze({ ...def, retention: Object.freeze({ ...r }) });
}

/** Hours of notice before erasure under the Third Schedule. */
export const DEFAULT_ERASURE_NOTICE_HOURS = 48;

/**
 * Classes of Data Fiduciary in the Third Schedule to the DPDP Rules, 2025, with the
 * user threshold and inactivity period. Verify against the notified Rules before relying on it.
 */
export const THIRD_SCHEDULE = Object.freeze({
  ecommerce: { label: "E-commerce entity", minRegisteredUsers: 2_00_00_000, inactivityYears: 3 },
  onlineGaming: { label: "Online gaming intermediary", minRegisteredUsers: 50_00_000, inactivityYears: 3 },
  socialMedia: { label: "Social media intermediary", minRegisteredUsers: 2_00_00_000, inactivityYears: 3 },
} as const);

export type ThirdScheduleClass = keyof typeof THIRD_SCHEDULE;

/** Inactivity retention rule for a Third Schedule class. */
export function thirdScheduleRetention(cls: ThirdScheduleClass): RetentionRule {
  return { kind: "inactivity", years: THIRD_SCHEDULE[cls].inactivityYears, noticeHours: DEFAULT_ERASURE_NOTICE_HOURS };
}

export interface RetentionContext {
  collectedAt: DateInput;
  /** Last time the principal used the service or exercised a right. Default: `collectedAt`. */
  lastActivityAt?: DateInput;
  /** When consent for this purpose was withdrawn, if it was. */
  withdrawnAt?: DateInput;
}

/**
 * When data held for this rule must be erased, or `null` if no date is due yet
 * (an `until-withdrawn` purpose that is still active). A withdrawal always makes erasure
 * due at withdrawal for consent-based data. Laws that require longer retention take
 * precedence; handle those in your own code.
 */
export function erasureDueDate(rule: RetentionRule, ctx: RetentionContext): Date | null {
  if (ctx.withdrawnAt !== undefined) {
    const withdrawn = toDate(ctx.withdrawnAt, "withdrawnAt");
    const scheduled = scheduledErasure(rule, ctx);
    return scheduled && scheduled < withdrawn ? scheduled : withdrawn;
  }
  return scheduledErasure(rule, ctx);
}

function scheduledErasure(rule: RetentionRule, ctx: RetentionContext): Date | null {
  switch (rule.kind) {
    case "fixed":
      return addDays(toDate(ctx.collectedAt, "collectedAt"), rule.days);
    case "inactivity": {
      const collected = toDate(ctx.collectedAt, "collectedAt");
      const last = ctx.lastActivityAt === undefined ? collected : toDate(ctx.lastActivityAt, "lastActivityAt");
      return addYears(last > collected ? last : collected, rule.years);
    }
    case "until-withdrawn":
      return null;
  }
}

/**
 * When to tell the principal their data is about to be erased: `noticeHours` before
 * {@link erasureDueDate}. Only inactivity rules need advance notice; returns `null` otherwise.
 */
export function erasureNoticeDate(rule: RetentionRule, ctx: RetentionContext): Date | null {
  if (rule.kind !== "inactivity" || ctx.withdrawnAt !== undefined) return null;
  const due = erasureDueDate(rule, ctx);
  return due && addHours(due, -(rule.noticeHours ?? DEFAULT_ERASURE_NOTICE_HOURS));
}
