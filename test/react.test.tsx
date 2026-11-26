import { act, renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { createConsent, isConsentValid } from "../src";
import { useConsentPreferences } from "../src/react";

const purposes = [
  { id: "delivery", description: "Deliver orders", required: true },
  { id: "marketing", description: "Offers" },
  { id: "analytics", description: "Usage analytics" },
];
const opts = { purposes, principalId: "p1", noticeVersion: "v1" };

describe("useConsentPreferences", () => {
  it("pre-ticks only required purposes and cannot untick them", () => {
    const { result } = renderHook(() => useConsentPreferences(opts));
    expect(result.current.items.map((i) => i.checked)).toEqual([true, false, false]);
    act(() => result.current.toggle("delivery"));
    expect(result.current.items[0]!.checked).toBe(true);
    act(() => result.current.acceptAll());
    act(() => result.current.rejectAll());
    expect(result.current.items.map((i) => i.checked)).toEqual([true, false, false]);
  });

  it("builds a new record from the switches", () => {
    const { result } = renderHook(() => useConsentPreferences(opts));
    act(() => result.current.toggle("marketing"));
    expect(result.current.isDirty).toBe(true);
    const at = new Date("2026-01-01T00:00:00Z");
    const record = result.current.toRecord(at)!;
    expect(record.purposes.map((p) => p.purposeId)).toEqual(["delivery", "marketing"]);
  });

  it("withdraws and grants against an existing record", () => {
    const current = createConsent({ principalId: "p1", purposeIds: ["delivery", "marketing"], noticeVersion: "v1", method: "checkbox", at: "2025-01-01T00:00:00Z" });
    const { result } = renderHook(() => useConsentPreferences({ ...opts, current }));
    expect(result.current.items.map((i) => i.checked)).toEqual([true, true, false]);
    act(() => result.current.toggle("marketing"));
    act(() => result.current.toggle("analytics"));
    const at = new Date("2026-01-01T00:00:00Z");
    const next = result.current.toRecord(at)!;
    const later = new Date("2026-01-02T00:00:00Z");
    expect(isConsentValid(next, "marketing", later)).toBe(false);
    expect(isConsentValid(next, "analytics", later)).toBe(true);
    expect(isConsentValid(next, "delivery", later)).toBe(true);
  });
});
