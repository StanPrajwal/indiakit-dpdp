import { DPDPError } from "./errors";
import { addDays, addHours, addYears, toDate, type DateInput } from "./time";
import type { RULES_COMMENCEMENT } from "./commencement";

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
  /**
   * True if the purpose involves tracking, behavioural monitoring or targeted advertising.
   * Section 9(3) bars these for children unless an exemption under Section 9(4) or 9(5) applies.
   */
  tracksOrTargets?: boolean;
}

/**
 * False for purposes Section 9(3) bars for children (tracking, behavioural monitoring,
 * targeted advertising). Exemptions under Section 9(4) and 9(5) are not modelled.
 */
export function isAllowedForChildren(purpose: Pick<PurposeDefinition, "tracksOrTargets">): boolean {
  return !purpose.tracksOrTargets;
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

/** Rule 8(2): the principal must be told "at least forty-eight hours" before the period ends. */
export const DEFAULT_ERASURE_NOTICE_HOURS = 48;

/**
 * Rule 6(1)(e) and Rule 8(3): logs, traffic data and personal data processed must be kept for
 * at least one year from processing (Rule 8(3) for the Seventh Schedule purposes), unless
 * another law says otherwise. {@link erasureDueDate} does not apply this floor; check it
 * before deleting logs.
 */
export const MINIMUM_LOG_RETENTION_YEARS = 1;

/**
 * Classes of Data Fiduciary in the Third Schedule to the DPDP Rules, 2025. The period is three
 * years from the later of the principal's last approach to the fiduciary (for the purpose or to
 * exercise rights) and the commencement of the Rules. It does not apply to data kept only so the
 * user can reach their account or a virtual token usable for money, goods or services.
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
  /**
   * Last time the principal approached you for the specified purpose or exercised a right
   * (Section 8(8)). Only contact the principal initiated counts, in person or electronically or
   * physically (Section 8(11)); your own emails or notifications do not. Default: `collectedAt`.
   */
  lastActivityAt?: DateInput;
  /**
   * For `inactivity` rules: the period never starts before this date. The Third Schedule counts
   * from the commencement of the Rules when that is later than the last activity. Pass the
   * commencement date your counsel advises (see {@link RULES_COMMENCEMENT}).
   */
  countFromNoEarlierThan?: DateInput;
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
      let start = last > collected ? last : collected;
      if (ctx.countFromNoEarlierThan !== undefined) {
        const floor = toDate(ctx.countFromNoEarlierThan, "countFromNoEarlierThan");
        if (floor > start) start = floor;
      }
      return addYears(start, rule.years);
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
