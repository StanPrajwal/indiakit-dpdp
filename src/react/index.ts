import { useCallback, useMemo, useState } from "react";
import {
  activePurposes,
  createConsent,
  grantPurposes,
  withdrawConsent,
  type ConsentMethod,
  type ConsentRecord,
} from "../consent";
import type { NoticeLanguage } from "../notice";

export interface ConsentPurposeOption {
  id: string;
  description: string;
  /**
   * Shown as on and locked, for processing the service cannot work without. Only use this
   * for purposes that are truly necessary; bundling optional ones breaks Section 6(1).
   */
  required?: boolean;
}

export interface UseConsentPreferencesOptions {
  purposes: readonly ConsentPurposeOption[];
  principalId: string;
  noticeVersion: string;
  method?: ConsentMethod;
  language?: NoticeLanguage;
  /** The principal's current record, if any. Switches start from its active purposes. */
  current?: ConsentRecord | null;
}

export interface ConsentPreferenceItem extends ConsentPurposeOption {
  checked: boolean;
}

export interface ConsentPreferences {
  items: ConsentPreferenceItem[];
  toggle(id: string): void;
  acceptAll(): void;
  /** Turns off everything that is not required. */
  rejectAll(): void;
  /** True if the switches differ from `current`. */
  isDirty: boolean;
  /**
   * The record to save: a new one, or `current` with purposes granted or withdrawn.
   * Returns `null` if there is no current record and nothing is switched on.
   */
  toRecord(at?: Date): ConsentRecord | null;
}

/**
 * Headless consent preferences: one switch per purpose, nothing pre-ticked except
 * `required` purposes. Renders nothing; bind `items` to your own checkboxes.
 */
export function useConsentPreferences(options: UseConsentPreferencesOptions): ConsentPreferences {
  const { purposes, principalId, noticeVersion, method = "checkbox", language, current } = options;

  const initial = useMemo(() => {
    const active = new Set(current ? activePurposes(current) : []);
    return Object.fromEntries(purposes.map((p) => [p.id, Boolean(p.required) || active.has(p.id)]));
  }, [purposes, current]);

  const [checked, setChecked] = useState<Record<string, boolean>>(initial);

  const toggle = useCallback(
    (id: string) => {
      if (purposes.find((p) => p.id === id)?.required) return;
      setChecked((c) => ({ ...c, [id]: !c[id] }));
    },
    [purposes],
  );
  const acceptAll = useCallback(() => setChecked(Object.fromEntries(purposes.map((p) => [p.id, true]))), [purposes]);
  const rejectAll = useCallback(
    () => setChecked(Object.fromEntries(purposes.map((p) => [p.id, Boolean(p.required)]))),
    [purposes],
  );

  const isDirty = purposes.some((p) => Boolean(checked[p.id]) !== Boolean(initial[p.id]));

  const toRecord = useCallback(
    (at: Date = new Date()): ConsentRecord | null => {
      const on = purposes.filter((p) => checked[p.id]).map((p) => p.id);
      if (!current) {
        if (on.length === 0) return null;
        return createConsent({ principalId, purposeIds: on, noticeVersion, method, language, at });
      }
      const active = new Set(activePurposes(current, at));
      const toGrant = on.filter((id) => !active.has(id));
      const toWithdraw = purposes.filter((p) => !checked[p.id] && active.has(p.id)).map((p) => p.id);
      let next = current;
      if (toGrant.length > 0) next = grantPurposes(next, toGrant, { at, noticeVersion });
      if (toWithdraw.length > 0) next = withdrawConsent(next, { purposeIds: toWithdraw, at });
      return next;
    },
    [purposes, checked, current, principalId, noticeVersion, method, language],
  );

  const items = purposes.map((p) => ({ ...p, checked: Boolean(checked[p.id]) }));
  return { items, toggle, acceptAll, rejectAll, isDirty, toRecord };
}
