/**
 * Where a woman is in pregnancy and after birth, from her MCH forms, against
 * the MoHFW schedules: four ANC visits (SBA guidelines) with the monthly PMSMA
 * check on the 9th, and the home-based newborn care (HBNC) postnatal visits.
 */
import type { FormEntry } from "./api";
import { DAY, WEEK, last, num, ofSlug, time } from "./answers";

/** MoHFW: at least four ANC visits, each in its window of gestation (weeks). */
export const ANC_VISITS = [
  { label: "Up to 12 wk", at: 12, from: 0, to: 13 },
  { label: "14–26 wk", at: 26, from: 13, to: 27 },
  { label: "28–34 wk", at: 34, from: 27, to: 35 },
  { label: "36 wk to term", at: 36, from: 35, to: 43 },
] as const;

/**
 * Postnatal visits (MoHFW PNC and HBNC): day 1, 3, 7 and 42 for every
 * mother and baby; the ASHA also visits on days 14, 21 and 28. `key` is the
 * answer on the postnatal form; `from` and `to` are days after birth.
 */
export const PNC_SCHEDULE = [
  { key: "Day 1 (within 24 hours)", label: "Day 1", from: 0, to: 1.5 },
  { key: "Day 3", label: "Day 3", from: 1.5, to: 5 },
  { key: "Day 7", label: "Day 7", from: 5, to: 10.5 },
  { key: "Day 14", label: "Day 14", from: 10.5, to: 17.5 },
  { key: "Day 21", label: "Day 21", from: 17.5, to: 24.5 },
  { key: "Day 28", label: "Day 28", from: 24.5, to: 35 },
  { key: "Day 42 (6 weeks)", label: "Day 42", from: 35, to: 49 },
] as const;

export type SlotState = "done" | "missed" | "due" | "upcoming";

export interface Slot {
  label: string;
  /** Week of gestation (ANC) or day after birth (PNC) the contact is due. */
  at: number;
  state: SlotState;
  /** When the contact that fills the slot happened, in ms. */
  doneAt?: number;
}

export interface PregnancyView {
  stage: "none" | "pregnant" | "postnatal";
  lmp?: number;
  edd?: number;
  /** Completed weeks and days of gestation, while pregnant. */
  gaWeeks?: number;
  gaDays?: number;
  trimester?: 1 | 2 | 3;
  contacts: number;
  /** ANC contacts marked as a PMSMA check (9th of the month). */
  pmsma: number;
  anc: Slot[];
  birth?: { time: number; mode?: string; weight?: number; ga?: number };
  /** Days since birth, after a birth record. */
  daysSinceBirth?: number;
  pnc: Slot[];
}

const PREGNANCY = 280 * DAY;

export function pregnancyView(
  entries: FormEntry[],
  now = Date.now(),
): PregnancyView {
  const registration = last(ofSlug(entries, "mch-anc-registration"));
  if (!registration)
    return { stage: "none", contacts: 0, pmsma: 0, anc: [], pnc: [] };

  const a = registration.answers;
  const lmp =
    time(a.lmp) ??
    (time(a.edd) !== undefined ? time(a.edd)! - PREGNANCY : undefined);
  const edd = time(a.edd) ?? (lmp !== undefined ? lmp + PREGNANCY : undefined);
  const start = lmp ?? registration.time - 12 * WEEK;

  const birthEntry = ofSlug(entries, "mch-birth-record").find(
    (e) => (time(e.answers.birth_datetime) ?? e.time) >= start,
  );
  const birthTime = birthEntry
    ? (time(birthEntry.answers.birth_datetime) ?? birthEntry.time)
    : undefined;
  const end = birthTime ?? now;

  const gaAt = (t: number) =>
    lmp === undefined ? undefined : (t - lmp) / WEEK;
  const contactsInPregnancy = ofSlug(entries, "mch-anc-contact").filter(
    (e) => e.time >= start && e.time <= end + DAY,
  );
  const contactGa = contactsInPregnancy.map((e) => ({
    time: e.time,
    ga: num(e.answers.ga_weeks) ?? gaAt(e.time),
  }));

  const currentGa = gaAt(end);
  const anc: Slot[] = ANC_VISITS.map((w) => {
    const hit = contactGa.find(
      (c) => c.ga !== undefined && c.ga >= w.from && c.ga < w.to,
    );
    let state: SlotState;
    if (hit) state = "done";
    else if (currentGa === undefined) state = "upcoming";
    else if (birthTime !== undefined)
      state = currentGa >= w.from ? "missed" : "upcoming";
    else if (currentGa >= w.to) state = "missed";
    else if (currentGa >= w.from) state = "due";
    else state = "upcoming";
    return { label: w.label, at: w.at, state, doneAt: hit?.time };
  });

  const view: PregnancyView = {
    stage: birthTime === undefined ? "pregnant" : "postnatal",
    lmp,
    edd,
    contacts: contactsInPregnancy.length,
    pmsma: contactsInPregnancy.filter((e) => e.answers.pmsma === "true").length,
    anc,
    pnc: [],
  };

  if (birthTime === undefined) {
    if (currentGa !== undefined) {
      const days = Math.max(0, Math.floor(currentGa * 7));
      view.gaWeeks = Math.floor(days / 7);
      view.gaDays = days % 7;
      view.trimester = view.gaWeeks < 14 ? 1 : view.gaWeeks < 28 ? 2 : 3;
    }
    return view;
  }

  // After the birth, contacts that were never due drop off the schedule.
  view.anc = anc.filter((slot) => slot.state !== "upcoming");
  const b = birthEntry!.answers;
  view.birth = {
    time: birthTime,
    mode: b.mode as string,
    weight: num(b.birth_weight),
    ga: num(b.ga_at_birth),
  };
  const daysSince = (now - birthTime) / DAY;
  view.daysSinceBirth = Math.floor(daysSince);
  const pncEntries = ofSlug(entries, "mch-pnc-mother").filter(
    (e) => e.time >= birthTime,
  );
  view.pnc = PNC_SCHEDULE.map((slot) => {
    const hit = pncEntries.find((e) => {
      if (e.answers.pnc_contact) return e.answers.pnc_contact === slot.key;
      const d = (e.time - birthTime) / DAY;
      return d >= slot.from && d < slot.to;
    });
    let state: SlotState;
    if (hit) state = "done";
    else if (daysSince >= slot.to) state = "missed";
    else if (daysSince >= slot.from) state = "due";
    else state = "upcoming";
    return { label: slot.label, at: slot.from, state, doneAt: hit?.time };
  });
  return view;
}
