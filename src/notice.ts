import { DPDPError } from "./errors";

/**
 * The 22 languages in the Eighth Schedule to the Constitution, as ISO 639 codes.
 * Section 5(3) of the DPDP Act lets a Data Principal read the notice in English
 * or any of these.
 */
export const SCHEDULED_LANGUAGES = Object.freeze({
  as: "Assamese",
  bn: "Bengali",
  brx: "Bodo",
  doi: "Dogri",
  gu: "Gujarati",
  hi: "Hindi",
  kn: "Kannada",
  ks: "Kashmiri",
  kok: "Konkani",
  mai: "Maithili",
  ml: "Malayalam",
  mni: "Manipuri",
  mr: "Marathi",
  ne: "Nepali",
  or: "Odia",
  pa: "Punjabi",
  sa: "Sanskrit",
  sat: "Santali",
  sd: "Sindhi",
  ta: "Tamil",
  te: "Telugu",
  ur: "Urdu",
} as const);

export type ScheduledLanguage = keyof typeof SCHEDULED_LANGUAGES;
/** English or one of the {@link SCHEDULED_LANGUAGES}. */
export type NoticeLanguage = "en" | ScheduledLanguage;

/** True if `code` is English or an Eighth Schedule language code. */
export function isNoticeLanguage(code: string): code is NoticeLanguage {
  return code === "en" || Object.prototype.hasOwnProperty.call(SCHEDULED_LANGUAGES, code);
}

export interface NoticePurpose {
  /** Stable id used in consent records, e.g. `"order-delivery"`. */
  id: string;
  /** The specified purpose, in plain language. */
  description: string;
  /** Itemised personal data collected for this purpose, e.g. `["name", "mobile", "address"]`. */
  dataItems: readonly string[];
  /** The goods or services provided, or uses enabled, by this processing (Rule 3(b)(ii)). */
  enables: string;
}

export interface NoticeInput {
  /** Bump this whenever the text changes; consent records store it. */
  version: string;
  fiduciary: { name: string; contact?: string };
  purposes: readonly NoticePurpose[];
  /** Link or method to withdraw consent. Withdrawal must be as easy as giving consent (Section 6(4)). */
  withdrawUrl: string;
  /** Link or method to exercise rights under Sections 11–14. */
  rightsUrl: string;
  /**
   * Contact of the Data Protection Officer or other person authorised to respond to the
   * principal (Section 6(3), 8(9)), who also handles grievances (Section 8(10)).
   */
  grievanceContact: string;
  /** Default `"en"`. */
  language?: NoticeLanguage;
  /** How to complain to the Data Protection Board (Section 5(1)(iii)). A generic sentence is used if omitted. */
  boardComplaintInfo?: string;
}

export interface Notice extends Required<Omit<NoticeInput, "fiduciary" | "purposes">> {
  fiduciary: { name: string; contact?: string };
  purposes: readonly NoticePurpose[];
}

export type NoticeIssueCode =
  | "NO_VERSION"
  | "NO_FIDUCIARY"
  | "NO_PURPOSES"
  | "DUPLICATE_PURPOSE_ID"
  | "PURPOSE_NO_ID"
  | "PURPOSE_NO_DESCRIPTION"
  | "PURPOSE_NO_DATA_ITEMS"
  | "PURPOSE_NO_ENABLES"
  | "NO_WITHDRAW_METHOD"
  | "NO_RIGHTS_METHOD"
  | "NO_GRIEVANCE_CONTACT"
  | "UNSUPPORTED_LANGUAGE";

export interface NoticeIssue {
  code: NoticeIssueCode;
  message: string;
  /** Dotted path to the field, e.g. `"purposes.1.dataItems"`. */
  path: string;
}

export const DEFAULT_BOARD_COMPLAINT_INFO =
  "If you are not satisfied with how we handle your grievance, you may complain to the Data Protection Board of India.";

const blank = (s: unknown) => typeof s !== "string" || s.trim() === "";

/**
 * Checks a notice against the items Section 5 and Rule 3 ask for: itemised personal data, the
 * specified purpose and what it enables, and how to withdraw consent, exercise rights and
 * complain to the Board. Returns an empty
 * array when nothing is missing. It checks structure only, not whether the wording
 * is clear and plain.
 */
export function validateNotice(input: NoticeInput): NoticeIssue[] {
  const issues: NoticeIssue[] = [];
  const add = (code: NoticeIssueCode, path: string, message: string) => issues.push({ code, path, message });

  if (blank(input.version)) add("NO_VERSION", "version", "Notice needs a version so consent records can point to it.");
  if (blank(input.fiduciary?.name)) add("NO_FIDUCIARY", "fiduciary.name", "Name the Data Fiduciary.");

  if (!input.purposes || input.purposes.length === 0) {
    add("NO_PURPOSES", "purposes", "List at least one specified purpose.");
  } else {
    const seen = new Set<string>();
    input.purposes.forEach((p, i) => {
      if (blank(p.id)) add("PURPOSE_NO_ID", `purposes.${i}.id`, "Each purpose needs an id.");
      else if (seen.has(p.id)) add("DUPLICATE_PURPOSE_ID", `purposes.${i}.id`, `Purpose id "${p.id}" is used twice.`);
      else seen.add(p.id);
      if (blank(p.description)) add("PURPOSE_NO_DESCRIPTION", `purposes.${i}.description`, "Describe the purpose.");
      if (!p.dataItems || p.dataItems.filter((d) => !blank(d)).length === 0) {
        add("PURPOSE_NO_DATA_ITEMS", `purposes.${i}.dataItems`, "Itemise the personal data used for this purpose.");
      }
      if (blank(p.enables)) {
        add("PURPOSE_NO_ENABLES", `purposes.${i}.enables`, "Describe the goods, services or uses this processing enables.");
      }
    });
  }

  if (blank(input.withdrawUrl)) add("NO_WITHDRAW_METHOD", "withdrawUrl", "Say how to withdraw consent.");
  if (blank(input.rightsUrl)) add("NO_RIGHTS_METHOD", "rightsUrl", "Say how to exercise data principal rights.");
  if (blank(input.grievanceContact)) add("NO_GRIEVANCE_CONTACT", "grievanceContact", "Give a grievance contact.");
  if (input.language !== undefined && !isNoticeLanguage(input.language)) {
    add("UNSUPPORTED_LANGUAGE", "language", `"${input.language}" is not English or an Eighth Schedule language.`);
  }
  return issues;
}

/**
 * Validates and normalises a notice, filling defaults. Throws `DPDPError("INVALID_NOTICE")`
 * with the issue list in `details` if {@link validateNotice} finds anything.
 */
export function buildNotice(input: NoticeInput): Notice {
  const issues = validateNotice(input);
  if (issues.length > 0) {
    throw new DPDPError("INVALID_NOTICE", `Notice is incomplete: ${issues.map((i) => i.code).join(", ")}`, issues);
  }
  return Object.freeze({
    version: input.version,
    fiduciary: { ...input.fiduciary },
    purposes: input.purposes.map((p) => Object.freeze({ ...p, dataItems: [...p.dataItems] })),
    withdrawUrl: input.withdrawUrl,
    rightsUrl: input.rightsUrl,
    grievanceContact: input.grievanceContact,
    language: input.language ?? "en",
    boardComplaintInfo: input.boardComplaintInfo ?? DEFAULT_BOARD_COMPLAINT_INFO,
  });
}
