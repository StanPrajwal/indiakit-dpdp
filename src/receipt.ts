import type { ConsentRecord } from "./consent";

/**
 * One link in a tamper-evident log of consent changes. Each entry's hash covers the
 * record and the previous entry's hash, so editing or removing an earlier entry
 * breaks every hash after it.
 */
export interface ConsentReceipt {
  record: ConsentRecord;
  prevHash: string | null;
  /** Lower-case hex SHA-256. */
  hash: string;
}

/** JSON with object keys sorted and `undefined` values dropped, so equal data always hashes the same. */
export function canonicalJSON(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value) ?? "null";
  if (Array.isArray(value)) return `[${value.map((v) => (v === undefined ? "null" : canonicalJSON(v))).join(",")}]`;
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonicalJSON(v)}`).join(",")}}`;
}

async function sha256Hex(text: string): Promise<string> {
  const bytes = new TextEncoder().encode(text);
  const digest = await globalThis.crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** Creates the next receipt. Pass the previous receipt's `hash`, or `null` for the first one. */
export async function createReceipt(record: ConsentRecord, prevHash: string | null = null): Promise<ConsentReceipt> {
  const hash = await sha256Hex(canonicalJSON({ prevHash, record }));
  return { record, prevHash, hash };
}

export type ReceiptChainResult = { valid: true } | { valid: false; brokenAt: number; reason: "hash-mismatch" | "broken-link" };

/** Recomputes every hash and checks each entry points at the one before it. */
export async function verifyReceiptChain(chain: readonly ConsentReceipt[]): Promise<ReceiptChainResult> {
  let prev: string | null = null;
  for (let i = 0; i < chain.length; i++) {
    const entry = chain[i]!;
    if (entry.prevHash !== prev) return { valid: false, brokenAt: i, reason: "broken-link" };
    const expected = await sha256Hex(canonicalJSON({ prevHash: entry.prevHash, record: entry.record }));
    if (expected !== entry.hash) return { valid: false, brokenAt: i, reason: "hash-mismatch" };
    prev = entry.hash;
  }
  return { valid: true };
}
