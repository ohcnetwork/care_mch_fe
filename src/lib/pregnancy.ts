/**
 * Where a woman is in pregnancy and after birth, from her MCH forms, against
 * the WHO 2016 eight-contact ANC model and the WHO 2022 postnatal schedule.
 */
import type { FormEntry } from "./api";
import { DAY, WEEK, last, num, ofSlug, time } from "./answers";

/** WHO 2016 ANC model: contacts at these weeks of gestation. */
export const ANC_WEEKS = [12, 20, 26, 30, 34, 36, 38, 40] as const;

/** Each scheduled contact covers gestation from `from` up to `to` weeks. */
const ANC_WINDOWS = ANC_WEEKS.map((week, i) => ({
  week,
  from: i === 0 ? 0 : (ANC_WEEKS[i - 1] + week) / 2,
  to: i === ANC_WEEKS.length - 1 ? 43 : (week + ANC_WEEKS[i + 1]) / 2,
}));

/** WHO 2022: at least four postnatal contacts in the first six weeks. */
export const PNC_SCHEDULE = [
  { key: "Within 24 hours", from: 0, to: 1 },
  { key: "48 to 72 hours", from: 1, to: 3.5 },
  { key: "7 to 14 days", from: 6, to: 15 },
  { key: "6 weeks", from: 35, to: 49 },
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
  if (!registration) return { stage: "none", contacts: 0, anc: [], pnc: [] };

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
  const anc: Slot[] = ANC_WINDOWS.map((w) => {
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
    return { label: `${w.week}w`, at: w.week, state, doneAt: hit?.time };
  });

  const view: PregnancyView = {
    stage: birthTime === undefined ? "pregnant" : "postnatal",
    lmp,
    edd,
    contacts: contactsInPregnancy.length,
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
    return { label: slot.key, at: slot.from, state, doneAt: hit?.time };
  });
  return view;
}
