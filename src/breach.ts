import { DPDPError } from "./errors";
import { addHours, toDate, toISO, type DateInput } from "./time";

/**
 * Hours after becoming aware of a breach to send the Board the detailed report, unless the
 * Board allows a longer period on a written request (Rule 7(2)(b)).
 */
export const BOARD_DETAILED_REPORT_HOURS = 72;

export interface BreachReportInput {
  /** When the fiduciary became aware of the breach. Deadlines run from here. */
  detectedAt: DateInput;
  /** What happened: nature and extent (Rule 7(1)(a), 7(2)(a)). */
  description: string;
  /** Kinds of personal data affected, e.g. `["name", "mobile", "address"]`. */
  dataTypes?: readonly string[];
  /** Number of Data Principals affected, if known. */
  affectedCount?: number;
  /** When the breach happened, if known (Rule 7(2)(a): timing). */
  occurredAt?: DateInput;
  /** Where the breach happened, e.g. a system or vendor (Rule 7(2)(a): location). */
  location?: string;
  /** Likely consequences or impact (Rule 7(1)(b), 7(2)(a)). */
  likelyConsequences?: string;
  /** Mitigation steps taken or planned (Rule 7(1)(c), 7(2)(b)(iii)). */
  mitigation?: string;
  /** Safety steps principals can take (Rule 7(1)(d)). */
  principalSafetySteps?: string;
  /** Events, circumstances and reasons leading to the breach (Rule 7(2)(b)(ii)). */
  circumstances?: string;
  /** Findings about who caused the breach (Rule 7(2)(b)(iv)). */
  causeFindings?: string;
  /** Remedial measures to prevent it happening again (Rule 7(2)(b)(v)). */
  preventiveMeasures?: string;
  /** When affected principals were told (Rule 7(2)(b)(vi) asks for a report on these intimations). */
  principalsIntimatedAt?: DateInput;
  id?: string;
}

export interface BreachReport {
  id: string;
  detectedAt: string;
  description: string;
  dataTypes: readonly string[];
  affectedCount?: number;
  occurredAt?: string;
  location?: string;
  likelyConsequences?: string;
  mitigation?: string;
  principalSafetySteps?: string;
  circumstances?: string;
  causeFindings?: string;
  preventiveMeasures?: string;
  principalsIntimatedAt?: string;
}

const TEXT_FIELDS = [
  "location",
  "likelyConsequences",
  "mitigation",
  "principalSafetySteps",
  "circumstances",
  "causeFindings",
  "preventiveMeasures",
] as const;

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
  if (input.principalsIntimatedAt !== undefined) {
    report.principalsIntimatedAt = toISO(input.principalsIntimatedAt, "principalsIntimatedAt");
  }
  for (const f of TEXT_FIELDS) if (input[f] !== undefined) report[f] = input[f];
  return report;
}

export interface BreachDeadlines {
  /**
   * Affected principals and the Board must be told "without delay" (Rule 7(1) and 7(2)(a)).
   * There is no fixed number of hours, so this is the detection time: act now.
   */
  initialIntimation: Date;
  /** Detailed report to the Board: 72 hours after detection, or the extension the Board allowed. */
  boardDetailedReport: Date;
}

/**
 * @param options.boardExtensionUntil a later deadline the Board allowed on a written request
 *   (Rule 7(2)(b)). Ignored if it is earlier than the 72-hour deadline.
 */
export function breachDeadlines(
  report: Pick<BreachReport, "detectedAt">,
  options: { boardExtensionUntil?: DateInput } = {},
): BreachDeadlines {
  const detected = toDate(report.detectedAt, "detectedAt");
  const standard = addHours(detected, BOARD_DETAILED_REPORT_HOURS);
  const extended = options.boardExtensionUntil === undefined ? null : toDate(options.boardExtensionUntil, "boardExtensionUntil");
  return { initialIntimation: detected, boardDetailedReport: extended && extended > standard ? extended : standard };
}

export type BreachReportField =
  | "dataTypes"
  | "affectedCount"
  | "occurredAt"
  | "location"
  | "likelyConsequences"
  | "mitigation"
  | "principalSafetySteps"
  | "circumstances"
  | "causeFindings"
  | "preventiveMeasures"
  | "principalsIntimatedAt";

/** Fields still empty that the intimations and the detailed report to the Board (Rule 7) will need. */
export function missingReportFields(report: BreachReport): BreachReportField[] {
  const missing: BreachReportField[] = [];
  if (report.dataTypes.length === 0) missing.push("dataTypes");
  if (report.affectedCount === undefined) missing.push("affectedCount");
  if (report.occurredAt === undefined) missing.push("occurredAt");
  for (const f of TEXT_FIELDS) if (!report[f]?.trim()) missing.push(f);
  if (report.principalsIntimatedAt === undefined) missing.push("principalsIntimatedAt");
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
