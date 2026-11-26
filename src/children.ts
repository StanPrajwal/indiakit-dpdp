import { DPDPError } from "./errors";
import { istDateParts, toDate, toISO, type DateInput } from "./time";

/** Under the DPDP Act a "child" is anyone under 18 (Section 2(f)). */
export const AGE_OF_MAJORITY = 18;

/** Completed years of age on `at`, using calendar dates in India. Throws for a birth date in the future. */
export function ageOn(dateOfBirth: DateInput, at: DateInput = new Date()): number {
  const dob = toDate(dateOfBirth, "dateOfBirth");
  const now = toDate(at, "at");
  if (dob > now) throw new DPDPError("FUTURE_DATE", "dateOfBirth is in the future.");
  const b = istDateParts(dob);
  const n = istDateParts(now);
  let age = n.year - b.year;
  if (n.month < b.month || (n.month === b.month && n.day < b.day)) age--;
  return age;
}

/** True if the person is a child, so verifiable consent from a parent or lawful guardian is needed (Section 9(1)). */
export function requiresParentalConsent(dateOfBirth: DateInput, at: DateInput = new Date()): boolean {
  return ageOn(dateOfBirth, at) < AGE_OF_MAJORITY;
}

/**
 * Section 9(1) covers two groups: children, and persons with a disability who have a lawful
 * guardian. Returns true if either applies. Pass `hasLawfulGuardian` for the second; omit
 * `dateOfBirth` if it is unknown.
 */
export function requiresGuardianConsent(
  person: { dateOfBirth?: DateInput; hasLawfulGuardian?: boolean },
  at: DateInput = new Date(),
): boolean {
  if (person.hasLawfulGuardian) return true;
  return person.dateOfBirth !== undefined && requiresParentalConsent(person.dateOfBirth, at);
}

/**
 * How the adult's identity and age were verified (Rule 10 of the DPDP Rules, 2025):
 * details the fiduciary already holds, details supplied voluntarily, or a virtual token
 * from an authorised entity such as DigiLocker.
 */
export type GuardianVerification = "existing-records" | "voluntary-details" | "virtual-token" | "other";

export interface ParentalConsent {
  childPrincipalId: string;
  guardianPrincipalId: string;
  verification: GuardianVerification;
  /** Token or reference id from the verifier, if any. Do not store raw identity documents here. */
  verificationRef?: string;
  verifiedAt: string;
}

export function createParentalConsent(input: {
  childPrincipalId: string;
  guardianPrincipalId: string;
  verification: GuardianVerification;
  verificationRef?: string;
  verifiedAt?: DateInput;
}): ParentalConsent {
  if (!input.childPrincipalId?.trim() || !input.guardianPrincipalId?.trim()) {
    throw new DPDPError("INVALID_INPUT", "childPrincipalId and guardianPrincipalId are required.");
  }
  if (input.childPrincipalId === input.guardianPrincipalId) {
    throw new DPDPError("INVALID_INPUT", "The guardian must be a different person from the child.");
  }
  const consent: ParentalConsent = {
    childPrincipalId: input.childPrincipalId,
    guardianPrincipalId: input.guardianPrincipalId,
    verification: input.verification,
    verifiedAt: toISO(input.verifiedAt ?? new Date(), "verifiedAt"),
  };
  if (input.verificationRef !== undefined) consent.verificationRef = input.verificationRef;
  return consent;
}
