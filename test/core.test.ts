import { describe, expect, it } from "vitest";
import {
  DPDPError,
  activePurposes,
  addYears,
  ageOn,
  breachDeadlines,
  buildNotice,
  classifyFields,
  createBreachReport,
  createConsent,
  createParentalConsent,
  createReceipt,
  createRequest,
  definePurpose,
  erasureDueDate,
  erasureNoticeDate,
  grantPurposes,
  isConsentValid,
  isOverdue,
  MemoryConsentStore,
  missingReportFields,
  principalIntimationText,
  requiresParentalConsent,
  requiresGuardianConsent,
  isAllowedForChildren,
  responseDeadline,
  SCHEDULED_LANGUAGES,
  RULES_COMMENCEMENT,
  THIRD_SCHEDULE,
  isRuleInForce,
  thirdScheduleRetention,
  transition,
  validateNotice,
  verifyReceiptChain,
  withdrawConsent,
  type NoticeInput,
} from "../src";

const T0 = "2026-01-01T00:00:00.000Z";

const goodNotice: NoticeInput = {
  version: "2026-01",
  fiduciary: { name: "Acme Retail Pvt Ltd" },
  purposes: [
    { id: "delivery", description: "Deliver your orders", dataItems: ["name", "mobile", "address"], enables: "Home delivery" },
    { id: "marketing", description: "Send offers", dataItems: ["email"], enables: "Discount emails" },
  ],
  withdrawUrl: "https://acme.example/privacy/withdraw",
  rightsUrl: "https://acme.example/privacy/rights",
  grievanceContact: "dpo@acme.example",
};

const codes = (e: unknown) => (e as DPDPError).code;

describe("notice", () => {
  it("accepts a complete notice and fills defaults", () => {
    expect(validateNotice(goodNotice)).toEqual([]);
    const n = buildNotice(goodNotice);
    expect(n.language).toBe("en");
    expect(n.boardComplaintInfo).toMatch(/Data Protection Board/);
  });

  it("lists exactly 22 scheduled languages and accepts each", () => {
    const langs = Object.keys(SCHEDULED_LANGUAGES);
    expect(langs).toHaveLength(22);
    for (const language of langs) {
      expect(validateNotice({ ...goodNotice, language: language as never })).toEqual([]);
    }
  });

  it("flags missing withdrawal method, duplicate ids, empty data items and bad language", () => {
    const issues = validateNotice({
      ...goodNotice,
      withdrawUrl: " ",
      language: "fr" as never,
      purposes: [goodNotice.purposes[0]!, { id: "delivery", description: "x", dataItems: [], enables: "" }],
    });
    expect(issues.map((i) => i.code).sort()).toEqual(
      ["DUPLICATE_PURPOSE_ID", "NO_WITHDRAW_METHOD", "PURPOSE_NO_DATA_ITEMS", "PURPOSE_NO_ENABLES", "UNSUPPORTED_LANGUAGE"].sort(),
    );
    expect(issues.find((i) => i.code === "PURPOSE_NO_DATA_ITEMS")?.path).toBe("purposes.1.dataItems");
  });

  it("buildNotice throws INVALID_NOTICE with the issues attached", () => {
    try {
      buildNotice({ ...goodNotice, purposes: [] });
      expect.unreachable();
    } catch (e) {
      expect(codes(e)).toBe("INVALID_NOTICE");
      expect((e as DPDPError).details).toEqual([expect.objectContaining({ code: "NO_PURPOSES" })]);
    }
  });
});

describe("consent", () => {
  const base = () =>
    createConsent({ id: "c1", principalId: "p1", purposeIds: ["delivery", "marketing"], noticeVersion: "2026-01", method: "checkbox", at: T0 });

  it("needs at least one purpose", () => {
    expect(() => createConsent({ principalId: "p1", purposeIds: [], noticeVersion: "v", method: "checkbox" })).toThrow(DPDPError);
  });

  it("is not valid before it was granted", () => {
    expect(isConsentValid(base(), "delivery", "2025-12-31T23:59:59Z")).toBe(false);
    expect(isConsentValid(base(), "delivery", T0)).toBe(true);
  });

  it("withdrawing one purpose leaves the others valid", () => {
    const r = withdrawConsent(base(), { purposeIds: ["marketing"], at: "2026-02-01T00:00:00Z" });
    expect(isConsentValid(r, "marketing", "2026-01-15T00:00:00Z")).toBe(true);
    expect(isConsentValid(r, "marketing", "2026-02-01T00:00:00Z")).toBe(false);
    expect(activePurposes(r, "2026-03-01T00:00:00Z")).toEqual(["delivery"]);
  });

  it("withdrawing everything and unknown purposes", () => {
    const r = withdrawConsent(base(), { at: "2026-02-01T00:00:00Z" });
    expect(activePurposes(r, "2026-02-02T00:00:00Z")).toEqual([]);
    expect(() => withdrawConsent(base(), { purposeIds: ["nope"] })).toThrow(/not in consent record/);
  });

  it("re-granting a withdrawn purpose starts a new grant and keeps records immutable", () => {
    const original = base();
    const withdrawn = withdrawConsent(original, { purposeIds: ["marketing"], at: "2026-02-01T00:00:00Z" });
    const regranted = grantPurposes(withdrawn, ["marketing", "analytics"], { at: "2026-03-01T00:00:00Z", noticeVersion: "2026-03" });
    expect(isConsentValid(regranted, "marketing", "2026-03-02T00:00:00Z")).toBe(true);
    expect(isConsentValid(regranted, "marketing", "2026-02-15T00:00:00Z")).toBe(false);
    expect(regranted.noticeVersion).toBe("2026-03");
    expect(original.purposes.every((p) => p.withdrawnAt === undefined)).toBe(true);
  });

  it("memory store round-trips", async () => {
    const store = new MemoryConsentStore();
    await store.put(base());
    expect((await store.get("p1"))?.id).toBe("c1");
    expect(await store.get("p2")).toBeNull();
  });
});

describe("receipts", () => {
  it("verifies an intact chain and detects tampering", async () => {
    const r1 = createConsent({ id: "c1", principalId: "p1", purposeIds: ["a", "b"], noticeVersion: "v1", method: "otp", at: T0 });
    const r2 = withdrawConsent(r1, { purposeIds: ["b"], at: "2026-02-01T00:00:00Z" });
    const e1 = await createReceipt(r1);
    const e2 = await createReceipt(r2, e1.hash);
    expect(e1.hash).toMatch(/^[0-9a-f]{64}$/);
    expect(await verifyReceiptChain([e1, e2])).toEqual({ valid: true });

    const tampered = { ...e1, record: { ...e1.record, method: "checkbox" as const } };
    expect(await verifyReceiptChain([tampered, e2])).toEqual({ valid: false, brokenAt: 0, reason: "hash-mismatch" });
    expect(await verifyReceiptChain([e2])).toEqual({ valid: false, brokenAt: 0, reason: "broken-link" });
  });

  it("hash does not depend on key order", async () => {
    const r = createConsent({ id: "c1", principalId: "p1", purposeIds: ["a"], noticeVersion: "v1", method: "otp", at: T0 });
    const reordered = Object.fromEntries(Object.entries(r).reverse()) as typeof r;
    expect((await createReceipt(reordered)).hash).toBe((await createReceipt(r)).hash);
  });
});

describe("purpose and retention", () => {
  it("legitimate use needs a Section 7 clause; consent must not have one", () => {
    const retention = { kind: "until-withdrawn" } as const;
    expect(() => definePurpose({ id: "x", description: "x", basis: "legitimate-use", retention })).toThrow(/Section 7/);
    expect(() => definePurpose({ id: "x", description: "x", basis: "consent", legitimateUse: "7a", retention })).toThrow();
    expect(definePurpose({ id: "x", description: "x", basis: "legitimate-use", legitimateUse: "7b", retention }).legitimateUse).toBe("7b");
  });

  it("Third Schedule: erase 3 years after last activity, notice 48 hours before", () => {
    const rule = thirdScheduleRetention("ecommerce");
    const ctx = { collectedAt: "2024-01-01T00:00:00Z", lastActivityAt: "2025-06-10T06:30:00Z" };
    expect(erasureDueDate(rule, ctx)?.toISOString()).toBe("2028-06-10T06:30:00.000Z");
    expect(erasureNoticeDate(rule, ctx)?.toISOString()).toBe("2028-06-08T06:30:00.000Z");
  });

  it("Third Schedule period never starts before the commencement floor", () => {
    const rule = thirdScheduleRetention("onlineGaming");
    const ctx = { collectedAt: "2023-01-01T00:00:00Z", countFromNoEarlierThan: RULES_COMMENCEMENT.fiduciaryObligations };
    expect(erasureDueDate(rule, ctx)?.toISOString()).toBe("2030-05-13T18:30:00.000Z");
    expect(THIRD_SCHEDULE.onlineGaming.minRegisteredUsers).toBe(5_000_000);
    expect(THIRD_SCHEDULE.ecommerce.minRegisteredUsers).toBe(20_000_000);
  });

  it("withdrawal makes erasure due at once; until-withdrawn has no date while active", () => {
    const rule = { kind: "until-withdrawn" } as const;
    expect(erasureDueDate(rule, { collectedAt: T0 })).toBeNull();
    expect(erasureDueDate(rule, { collectedAt: T0, withdrawnAt: "2026-05-01T00:00:00Z" })?.toISOString()).toBe("2026-05-01T00:00:00.000Z");
    expect(erasureNoticeDate(rule, { collectedAt: T0 })).toBeNull();
  });

  it("fixed retention counts days from collection", () => {
    expect(erasureDueDate({ kind: "fixed", days: 30 }, { collectedAt: T0 })?.toISOString()).toBe("2026-01-31T00:00:00.000Z");
  });

  it("addYears clamps 29 February in IST", () => {
    // 29 Feb 2024 10:00 IST
    expect(addYears("2024-02-29T04:30:00Z", 1).toISOString()).toBe("2025-02-28T04:30:00.000Z");
  });
});

describe("rights requests", () => {
  const req = () => createRequest({ id: "r1", type: "erasure", principalId: "p1", receivedAt: T0 });

  it("follows the state machine and records history", () => {
    const done = transition(transition(req(), "acknowledged", { at: "2026-01-02T00:00:00Z" }), "fulfilled", { at: "2026-01-05T00:00:00Z" });
    expect(done.status).toBe("fulfilled");
    expect(done.history.map((h) => h.status)).toEqual(["received", "acknowledged", "fulfilled"]);
    expect(() => transition(done, "in-progress")).toThrow(expect.objectContaining({ code: "INVALID_TRANSITION" }));
  });

  it("a rejection needs a reason", () => {
    expect(() => transition(req(), "rejected")).toThrow(/reason/);
    expect(transition(req(), "rejected", { note: "Identity not verified" }).status).toBe("rejected");
  });

  it("deadline defaults to 90 days and closed requests are never overdue", () => {
    expect(responseDeadline(req()).toISOString()).toBe("2026-04-01T00:00:00.000Z");
    expect(isOverdue(req(), "2026-04-01T00:00:00Z")).toBe(false);
    expect(isOverdue(req(), "2026-04-01T00:00:01Z")).toBe(true);
    expect(isOverdue(transition(req(), "fulfilled"), "2027-01-01T00:00:00Z")).toBe(false);
  });
});

describe("children", () => {
  it("turns 18 on the birthday in IST, not UTC", () => {
    const dob = "2008-11-26T00:00:00+05:30";
    // 25 Nov 2026 23:00 IST: still 17
    expect(requiresParentalConsent(dob, "2026-11-25T17:30:00Z")).toBe(true);
    // 26 Nov 2026 00:30 IST (still 25 Nov in UTC): 18
    expect(ageOn(dob, "2026-11-25T19:00:00Z")).toBe(18);
    expect(requiresParentalConsent(dob, "2026-11-25T19:00:00Z")).toBe(false);
  });

  it("guardian consent covers children and persons with a lawful guardian; tracking is barred for children", () => {
    expect(requiresGuardianConsent({ hasLawfulGuardian: true })).toBe(true);
    expect(requiresGuardianConsent({ dateOfBirth: "1990-01-01" }, T0)).toBe(false);
    expect(requiresGuardianConsent({ dateOfBirth: "2015-01-01" }, T0)).toBe(true);
    expect(requiresGuardianConsent({})).toBe(false);
    expect(isAllowedForChildren({ tracksOrTargets: true })).toBe(false);
    expect(isAllowedForChildren({})).toBe(true);
  });

  it("rejects invalid and future birth dates", () => {
    expect(() => ageOn("not a date")).toThrow(expect.objectContaining({ code: "INVALID_DATE" }));
    expect(() => ageOn("2030-01-01", T0)).toThrow(expect.objectContaining({ code: "FUTURE_DATE" }));
  });

  it("guardian must differ from child", () => {
    expect(() => createParentalConsent({ childPrincipalId: "a", guardianPrincipalId: "a", verification: "virtual-token" })).toThrow();
    expect(createParentalConsent({ childPrincipalId: "a", guardianPrincipalId: "b", verification: "virtual-token", verifiedAt: T0 }).verifiedAt).toBe(T0);
  });
});

describe("breach", () => {
  it("detailed report is due 72 hours after detection, across midnight IST", () => {
    const report = createBreachReport({ detectedAt: "2026-03-10T23:00:00+05:30", description: "Orders DB exposed" });
    const d = breachDeadlines(report);
    expect(d.initialIntimation.toISOString()).toBe("2026-03-10T17:30:00.000Z");
    expect(d.boardDetailedReport.toISOString()).toBe("2026-03-13T17:30:00.000Z");
  });

  it("uses a Board extension only when it is later than 72 hours", () => {
    const report = createBreachReport({ detectedAt: T0, description: "x" });
    expect(breachDeadlines(report, { boardExtensionUntil: "2026-01-10T00:00:00Z" }).boardDetailedReport.toISOString()).toBe("2026-01-10T00:00:00.000Z");
    expect(breachDeadlines(report, { boardExtensionUntil: "2026-01-02T00:00:00Z" }).boardDetailedReport.toISOString()).toBe("2026-01-04T00:00:00.000Z");
  });

  it("lists missing fields and drafts the principal notice", () => {
    const report = createBreachReport({
      detectedAt: T0,
      description: "Orders DB exposed",
      dataTypes: ["name", "mobile"],
      mitigation: "Access revoked",
    });
    expect(missingReportFields(report)).toEqual([
      "affectedCount",
      "occurredAt",
      "location",
      "likelyConsequences",
      "principalSafetySteps",
      "circumstances",
      "causeFindings",
      "preventiveMeasures",
      "principalsIntimatedAt",
    ]);
    const text = principalIntimationText(report, { fiduciaryName: "Acme", contact: "dpo@acme.example" });
    expect(text).toContain("Data involved: name, mobile");
    expect(text).toContain("IST");
    expect(() => createBreachReport({ detectedAt: T0, description: "x", affectedCount: -1 })).toThrow();
  });
});

describe("commencement", () => {
  it("phases the Rules in from publication, one year and eighteen months (IST)", () => {
    expect(isRuleInForce(18, "2025-11-14T00:00:00+05:30")).toBe(true);
    expect(isRuleInForce(4, "2026-11-13T23:59:59+05:30")).toBe(false);
    expect(isRuleInForce(4, "2026-11-14T00:00:00+05:30")).toBe(true);
    expect(isRuleInForce(7, "2026-11-26T00:00:00+05:30")).toBe(false);
    expect(isRuleInForce(7, "2027-05-14T00:00:00+05:30")).toBe(true);
    expect(() => isRuleInForce(24)).toThrow(RangeError);
  });
});

describe("classifyFields", () => {
  it("finds PII by value and by key name, with nested paths", () => {
    const result = classifyFields({
      fullName: "Asha Rao",
      dob: "1990-01-01",
      contact: { mobile: "9876543210", email: "asha@example.com" },
      kyc: [{ pan: "ABCPE1234F" }],
      orderTotal: 499,
    });
    expect(result.fullName).toEqual(["name"]);
    expect(result.dob).toEqual(["dateOfBirth"]);
    expect(result["contact.mobile"]).toEqual(["mobile"]);
    expect(result["contact.email"]).toEqual(["email"]);
    expect(result["kyc.0.pan"]).toEqual(["pan"]);
    expect(result.orderTotal).toBeUndefined();
  });

  it("survives cycles", () => {
    const a: Record<string, unknown> = { name: "x" };
    a.self = a;
    expect(classifyFields(a)).toEqual({ name: ["name"] });
  });
});
