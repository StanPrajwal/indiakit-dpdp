import { findPII, type PIIType } from "indiakit-js";

/** Personal data spotted by field name rather than by value. */
export type FieldHint = "name" | "dateOfBirth" | "address" | "gender" | "location" | "ipAddress" | "health" | "biometric";

export type DataCategory = PIIType | FieldHint;

const KEY_HINTS: ReadonlyArray<[RegExp, FieldHint]> = [
  [/^(full_?|first_?|last_?|middle_?|sur|given_?|father_?s?_?|mother_?s?_?)?name$/i, "name"],
  [/^(dob|date_?of_?birth|birth_?date|birthday)$/i, "dateOfBirth"],
  [/(^|_)(address|addr|street|locality|landmark)(_?line_?\d)?$/i, "address"],
  [/^(gender|sex)$/i, "gender"],
  [/^(lat|latitude|lng|lon|longitude|geo_?location|location)$/i, "location"],
  [/^(ip|ip_?addr(ess)?|client_?ip)$/i, "ipAddress"],
  [/(diagnosis|medical|health|prescription|blood_?group)/i, "health"],
  [/(fingerprint|biometric|face_?(id|template)|iris)/i, "biometric"],
];

function hintForKey(key: string): FieldHint | null {
  const normal = key.replace(/([a-z])([A-Z])/g, "$1_$2");
  for (const [re, hint] of KEY_HINTS) if (re.test(normal)) return hint;
  return null;
}

export interface ClassifyOptions {
  /** Stop descending after this depth. Default 20. */
  maxDepth?: number;
}

/**
 * Walks an object and reports which fields hold personal data, by value (using
 * indiakit-js PII detection: Aadhaar, PAN, mobile, email, UPI, card, bank account, GSTIN)
 * and by field name (name, date of birth, address and similar). Useful for building the
 * data inventory behind a notice. Paths use dots and array indexes, e.g. `"users.0.pan"`.
 */
export function classifyFields(value: unknown, options: ClassifyOptions = {}): Record<string, DataCategory[]> {
  const maxDepth = options.maxDepth ?? 20;
  const out: Record<string, DataCategory[]> = {};
  const seen = new WeakSet<object>();

  const walk = (node: unknown, path: string, key: string | null, depth: number) => {
    const found = new Set<DataCategory>();
    if (key !== null) {
      const hint = hintForKey(key);
      if (hint && node !== null && node !== undefined && node !== "") found.add(hint);
    }
    if (typeof node === "string") {
      for (const m of findPII(node)) found.add(m.type);
    } else if (typeof node === "number" && Number.isSafeInteger(node)) {
      for (const m of findPII(String(node))) found.add(m.type);
    } else if (node !== null && typeof node === "object" && depth < maxDepth && !seen.has(node)) {
      seen.add(node);
      const entries = Array.isArray(node) ? node.map((v, i) => [String(i), v] as const) : Object.entries(node);
      for (const [k, v] of entries) {
        walk(v, path ? `${path}.${k}` : k, Array.isArray(node) ? null : k, depth + 1);
      }
    }
    if (found.size > 0 && path) out[path] = [...found];
  };

  walk(value, "", null, 0);
  return out;
}

export { findPII, redactPII, redactObject, containsPII, type PIIType } from "indiakit-js";
