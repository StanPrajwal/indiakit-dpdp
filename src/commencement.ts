import { toDate, type DateInput } from "./time";

/**
 * When the DPDP Rules, 2025 take effect (Rule 1), with the Rules published in the Gazette on
 * 14 November 2025. Dates are midnight IST.
 * - Rules 1, 2 and 17–21 (the Board): on publication.
 * - Rule 4 (Consent Managers): one year after publication.
 * - Rules 3, 5–16, 22 and 23 (notices, security, breaches, retention, children, rights and the rest): eighteen months after publication.
 */
export const RULES_COMMENCEMENT = Object.freeze({
  published: "2025-11-13T18:30:00.000Z",
  consentManagers: "2026-11-13T18:30:00.000Z",
  fiduciaryObligations: "2027-05-13T18:30:00.000Z",
} as const);

export type RulesPhase = keyof typeof RULES_COMMENCEMENT;

const RULE_PHASE: Record<number, RulesPhase> = {
  1: "published", 2: "published", 17: "published", 18: "published", 19: "published", 20: "published", 21: "published",
  4: "consentManagers",
  3: "fiduciaryObligations", 5: "fiduciaryObligations", 6: "fiduciaryObligations", 7: "fiduciaryObligations",
  8: "fiduciaryObligations", 9: "fiduciaryObligations", 10: "fiduciaryObligations", 11: "fiduciaryObligations",
  12: "fiduciaryObligations", 13: "fiduciaryObligations", 14: "fiduciaryObligations", 15: "fiduciaryObligations",
  16: "fiduciaryObligations", 22: "fiduciaryObligations", 23: "fiduciaryObligations",
};

/** True if the given rule (1–23) of the DPDP Rules, 2025 is in force at `at`. */
export function isRuleInForce(rule: number, at: DateInput = new Date()): boolean {
  const phase = RULE_PHASE[rule];
  if (!phase) throw new RangeError(`The DPDP Rules, 2025 have rules 1 to 23; got ${rule}.`);
  return toDate(at, "at").getTime() >= Date.parse(RULES_COMMENCEMENT[phase]);
}
