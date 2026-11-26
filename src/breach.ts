import { DPDPError } from "./errors";
import { addHours, toDate, toISO, type DateInput } from "./time";

/** Hours after becoming aware of a breach to send the Board the detailed report (Rule 7(2)(b)). */
export const BOARD_DETAILED_REPORT_HOURS = 72;

export interface BreachReportInput {
  /** When the fiduciary became aware of the breach. Deadlines run from here. */
  detectedAt: DateInput;
  /** What happened, e.g. "Unauthorised access to the orders database". */
  description: string;
  /** Kinds of personal data affected, e.g. `["name", "mobile", "address"]`. */
  dataTypes?: readonly string[];
  /** Number of Data Principals affected, if known. */
  affectedCount?: number;
  /** When and where the breach happened, if known. */
  occurredAt?: DateInput;
  likelyConsequences?: string;
  /** Mitigation steps taken or planned. */
  mitigation?: string;
  /** Safety steps principals can take. */
  principalSafetySteps?: string;
  id?: string;
}

export interface BreachReport {
  id: string;
  detectedAt: string;
  description: string;
  dataTypes: readonly string[];
  affectedCount?: number;
  occurredAt?: string;
  likelyConsequences?: string;
  mitigation?: string;
  principalSafetySteps?: string;
}

export function createBreachReport(input: BreachReportInput): BreachReport {
  if (!input.description?.trim()) throw new DPDPError("INVALID_INPUT", "Describe the breach.");
  if (input.affectedCount !== undefined && !(Number.isInteger(input.affectedCount) && input.affectedCount >= 0)) {
    throw new DPDPError("INVALID_INPUT", "affectedCount must be a non-negative integer.");
  }
  const report: BreachReport = {
    id: input.id ?? globalThis.crypto.randomUUID(),
    detectedAt: toISO(input.detectedAt, "detectedAt"),
    description: input.description,
    dataTypes: [...(input.dataTypes ?? [])],
  };
  if (input.affectedCount !== undefined) report.affectedCount = input.affectedCount;
  if (input.occurredAt !== undefined) report.occurredAt = toISO(input.occurredAt, "occurredAt");
  if (input.likelyConsequences !== undefined) report.likelyConsequences = input.likelyConsequences;
  if (input.mitigation !== undefined) report.mitigation = input.mitigation;
  if (input.principalSafetySteps !== undefined) report.principalSafetySteps = input.principalSafetySteps;
  return report;
}

export interface BreachDeadlines {
  /**
   * Principals and the Board must be told "without delay" (Rule 7(1) and 7(2)(a)).
   * There is no fixed number of hours, so this is the detection time: act now.
   */
  initialIntimation: Date;
  /** Detailed report to the Board: 72 hours after detection unless the Board allows longer. */
  boardDetailedReport: Date;
}

export function breachDeadlines(report: Pick<BreachReport, "detectedAt">): BreachDeadlines {
  const detected = toDate(report.detectedAt, "detectedAt");
  return { initialIntimation: detected, boardDetailedReport: addHours(detected, BOARD_DETAILED_REPORT_HOURS) };
}

export type BreachReportField = "dataTypes" | "affectedCount" | "occurredAt" | "likelyConsequences" | "mitigation" | "principalSafetySteps";

/** Fields still empty that the detailed report to the Board will need. */
export function missingReportFields(report: BreachReport): BreachReportField[] {
  const missing: BreachReportField[] = [];
  if (report.dataTypes.length === 0) missing.push("dataTypes");
  if (report.affectedCount === undefined) missing.push("affectedCount");
  if (report.occurredAt === undefined) missing.push("occurredAt");
  if (!report.likelyConsequences?.trim()) missing.push("likelyConsequences");
  if (!report.mitigation?.trim()) missing.push("mitigation");
  if (!report.principalSafetySteps?.trim()) missing.push("principalSafetySteps");
  return missing;
}

/**
 * Plain-English draft of the message to each affected principal (Rule 7(1)): what happened,
 * when, likely consequences, mitigation, safety steps and a contact. Review it before sending.
 */
export function principalIntimationText(report: BreachReport, contact: { fiduciaryName: string; contact: string }): string {
  const when = report.occurredAt ?? report.detectedAt;
  const lines = [
    `${contact.fiduciaryName} is writing to tell you about a personal data breach that may affect you.`,
    `What happened: ${report.description}`,
    `When: ${new Date(when).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "long", timeStyle: "short" })} IST`,
  ];
  if (report.dataTypes.length > 0) lines.push(`Data involved: ${report.dataTypes.join(", ")}`);
  if (report.likelyConsequences) lines.push(`Possible consequences: ${report.likelyConsequences}`);
  if (report.mitigation) lines.push(`What we are doing: ${report.mitigation}`);
  if (report.principalSafetySteps) lines.push(`What you can do: ${report.principalSafetySteps}`);
  lines.push(`Contact: ${contact.contact}`);
  return lines.join("\n");
}
