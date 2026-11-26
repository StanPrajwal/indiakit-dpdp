# indiakit-dpdp

Building blocks for India's **Digital Personal Data Protection Act, 2023** and the **DPDP Rules, 2025**, in TypeScript.

- **Notices**: check a privacy notice has everything Section 5 and Rule 3 ask for, in English or any of the 22 Eighth Schedule languages
- **Consent**: consent records per purpose, withdrawal, and point-in-time validity checks
- **Receipts**: a SHA-256 hash-chained, tamper-evident log of consent changes
- **Retention**: erasure dates, including the Third Schedule's 3-year inactivity rule with 48 hours' notice
- **Rights requests**: access, correction, erasure, nomination and grievance requests as a typed state machine with deadlines
- **Children**: an under-18 age gate in IST, and parental consent records
- **Breaches**: breach reports, the 72-hour Board deadline, and a draft notice for affected people
- **Data inventory**: find personal data fields in any object (uses [indiakit-js](https://www.npmjs.com/package/indiakit-js) PII detection)
- **React**: `useConsentPreferences`, a headless consent preferences hook

It has no database of its own. All functions are pure, and records are plain JSON you store however you like.

> **Not legal advice.** This library helps you put DPDP obligations into code. It does not make you compliant on its own. Periods and thresholds follow the Act and Rules as notified; check them against the official text and with counsel.

## Install

```bash
npm install indiakit-dpdp
```

## Quick start

```ts
import {
  buildNotice, createConsent, withdrawConsent, isConsentValid,
  createReceipt, verifyReceiptChain,
} from "indiakit-dpdp";

const notice = buildNotice({
  version: "2026-01",
  fiduciary: { name: "Acme Retail Pvt Ltd" },
  purposes: [
    { id: "delivery", description: "Deliver your orders", dataItems: ["name", "mobile", "address"], enables: "Home delivery" },
    { id: "marketing", description: "Send you offers", dataItems: ["email"], enables: "Discount emails" },
  ],
  withdrawUrl: "https://acme.example/privacy/withdraw",
  rightsUrl: "https://acme.example/privacy/rights",
  grievanceContact: "dpo@acme.example",
  language: "hi",
}); // throws DPDPError("INVALID_NOTICE") listing anything missing

let consent = createConsent({
  principalId: "user-42",
  purposeIds: ["delivery", "marketing"],
  noticeVersion: notice.version,
  method: "checkbox",
});
const r1 = await createReceipt(consent);

consent = withdrawConsent(consent, { purposeIds: ["marketing"] });
const r2 = await createReceipt(consent, r1.hash);

isConsentValid(consent, "marketing"); // false
await verifyReceiptChain([r1, r2]);   // { valid: true }
```

### Retention

```ts
import { thirdScheduleRetention, erasureDueDate, erasureNoticeDate } from "indiakit-dpdp";

const rule = thirdScheduleRetention("ecommerce"); // 3 years inactivity, 48h notice
erasureDueDate(rule, { collectedAt, lastActivityAt });
erasureNoticeDate(rule, { collectedAt, lastActivityAt });
```

### Rights requests

```ts
import { createRequest, transition, isOverdue } from "indiakit-dpdp";

let req = createRequest({ type: "erasure", principalId: "user-42" });
req = transition(req, "acknowledged");
req = transition(req, "fulfilled");
isOverdue(req); // false once closed; open requests are overdue after 90 days by default
```

### Children

```ts
import { requiresParentalConsent } from "indiakit-dpdp";
requiresParentalConsent("2010-05-01"); // true until their 18th birthday in IST
```

### Breaches

```ts
import { createBreachReport, breachDeadlines, missingReportFields, principalIntimationText } from "indiakit-dpdp";

const report = createBreachReport({ detectedAt: new Date(), description: "Orders DB exposed" });
breachDeadlines(report).boardDetailedReport; // detection + 72 hours
missingReportFields(report);                 // what the detailed report still needs
```

### Data inventory

```ts
import { classifyFields } from "indiakit-dpdp";
classifyFields(user);
// { "fullName": ["name"], "contact.mobile": ["mobile"], "kyc.0.pan": ["pan"], ... }
```

### React

```tsx
import { useConsentPreferences } from "indiakit-dpdp/react";

const prefs = useConsentPreferences({ purposes, principalId, noticeVersion, current });
prefs.items.map((p) => (
  <label key={p.id}>
    <input type="checkbox" checked={p.checked} disabled={p.required} onChange={() => prefs.toggle(p.id)} />
    {p.description}
  </label>
));
await store.put(prefs.toRecord()!);
```

Nothing is pre-ticked except purposes you mark `required`.

## Periods and thresholds used

| Value | Where it comes from |
|---|---|
| Tell the Board and affected principals "without delay" | Rule 7(1), 7(2)(a) |
| Detailed report to the Board within 72 hours, or longer if the Board allows on a written request | Rule 7(2)(b) |
| Erase after 3 years of inactivity, counted from the later of last activity and commencement | Rule 8(1), Third Schedule |
| Third Schedule classes: e-commerce and social media ≥ 2 crore users, online gaming ≥ 50 lakh users | Third Schedule |
| Notify at least 48 hours before erasure | Rule 8(2) |
| Keep logs and related data for at least 1 year | Rule 6(1)(e), Rule 8(3) |
| Respond to grievances within at most 90 days | Rule 14(3) |
| Child = under 18; parent verified via own records, voluntary details or a DigiLocker-style virtual token | Section 2(f), Rule 10 |
| Rules in force: Board rules 14 Nov 2025, Consent Manager rule 14 Nov 2026, everything else 14 May 2027 | Rule 1 |

| Children's data: no tracking, behavioural monitoring or targeted ads; guardian consent also for persons with a disability who have a lawful guardian | Section 9(1), 9(3) |

The one-year and eighteen-month phasing was checked against the Gazette copy of G.S.R. 843(E), which phases the Act's sections the same way. That issue is dated 13 November 2025 but was e-published on 14 November, the date used here. Values from the Act (Sections 2(f), 5–9, 11–14) were checked against the Gazette copy of the DPDP Act, 2023 (No. 22 of 2023, 11 August 2023). Values from the Rules were checked against a published reproduction of G.S.R. 846(E) and the Government of India's November 2025 explainer on PIB, not the Gazette copy of the Rules. Check those against the Gazette before relying on them.

## License

MIT
