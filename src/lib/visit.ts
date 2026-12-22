/**
 * What one visit needs: the forms to fill for its stage, which are done in
 * this encounter, when each was last filled, and what is due by the Indian
 * schedules (MoHFW ANC, PMSMA, DIPSI, HBNC, HBYC).
 */
import type { FormEntry } from "./api";
import { DAY, WEEK, last, ofSlug } from "./answers";
import { pregnancyView, type PregnancyView } from "./pregnancy";

export const VISITS = [
  "anc",
  "labour",
  "birth",
  "pnc",
  "newborn",
  "kmc",
  "well_child",
  "sick_child",
  "nutrition",
] as const;
export type Visit = (typeof VISITS)[number];

export interface StepDef {
  slug: string;
  /** Translation key of the step's label. */
  label: string;
  /** Filled once per pregnancy or once per child, not at every visit. */
  once?: boolean;
}

export const STEPS: Record<Visit, StepDef[]> = {
  anc: [
    { slug: "mch-anc-contact", label: "step_anc_contact" },
    { slug: "mch-anc-labs", label: "step_anc_labs" },
    { slug: "mch-gdm-dipsi", label: "step_dipsi" },
    { slug: "mch-anc-hrp-screen", label: "step_hrp", once: true },
    { slug: "mch-anc-counselling", label: "step_counselling" },
    { slug: "mch-birth-plan", label: "step_birth_plan", once: true },
  ],
  labour: [
    { slug: "mch-labour-care-guide", label: "step_partograph" },
    { slug: "mch-labour-supportive-care", label: "step_supportive" },
    { slug: "mch-birth-record", label: "step_birth_record", once: true },
  ],
  birth: [
    { slug: "mch-birth-record", label: "step_birth_record", once: true },
    { slug: "mch-pph-emotive", label: "step_pph" },
    { slug: "mch-essential-newborn-care", label: "step_enbc", once: true },
  ],
  pnc: [
    { slug: "mch-pnc-mother", label: "step_pnc" },
    { slug: "mch-pnc-mental-health", label: "step_epds" },
    { slug: "mch-family-planning", label: "step_fp" },
  ],
  newborn: [
    { slug: "mch-newborn-check", label: "step_newborn" },
    { slug: "mch-growth-measurements", label: "step_growth" },
    { slug: "mch-breastfeeding-assessment", label: "step_bf" },
  ],
  kmc: [
    { slug: "mch-kmc-log", label: "step_kmc" },
    { slug: "mch-newborn-check", label: "step_newborn" },
  ],
  well_child: [
    { slug: "mch-growth-measurements", label: "step_growth" },
    { slug: "mch-development-screen", label: "step_development" },
    { slug: "mch-child-feeding", label: "step_feeding" },
  ],
  sick_child: [
    { slug: "mch-imnci-assessment", label: "step_imnci" },
    { slug: "mch-growth-measurements", label: "step_growth" },
  ],
  nutrition: [
    { slug: "mch-growth-measurements", label: "step_growth" },
    { slug: "mch-wasting-assessment", label: "step_wasting" },
    { slug: "mch-otp-followup", label: "step_cmam" },
  ],
};

export const VISIT_FORMS = [
  ...new Set([
    "mch-anc-registration",
    ...Object.values(STEPS).flatMap((steps) => steps.map((s) => s.slug)),
  ]),
];

export type StepState = "done" | "todo" | "recorded";

export interface Step extends StepDef {
  state: StepState;
  /** When the form was last filled, in ms. */
  lastAt?: number;
  /** Translation key of a reason this step is due now. */
  due?: string;
}

/** HBYC home visits by the ASHA, in months of age. */
export const HBYC_MONTHS = [3, 6, 9, 12, 15] as const;
/** HBNC home visits, in days of age. */
export const HBNC_DAYS = [1, 3, 7, 14, 21, 28, 42] as const;

export interface VisitPlan {
  steps: Step[];
  done: number;
  /** Steps of this visit: the ones that are not filled once only, or not yet. */
  needed: number;
  pregnancy?: PregnancyView;
  /** Next scheduled contact, as a translation key and its values (`date` in ms). */
  next?: { key: string; values: Record<string, string | number> };
}

/** The 9th of the month on or after `now`: the PMSMA day. */
export function nextPmsmaDay(now: number): number {
  const d = new Date(now);
  const ninth = new Date(d.getFullYear(), d.getMonth(), 9);
  if (ninth.getTime() < new Date(d.toDateString()).getTime())
    ninth.setMonth(ninth.getMonth() + 1);
  return ninth.getTime();
}

function dueReason(
  visit: Visit,
  slug: string,
  view: PregnancyView | undefined,
  entries: FormEntry[],
): string | undefined {
  const ga = view?.gaWeeks;
  if (visit === "anc" && slug === "mch-gdm-dipsi" && ga !== undefined) {
    const tested = ofSlug(entries, slug);
    if (!tested.length) return "due_dipsi_first";
    if (ga >= 24 && ga <= 28 && view?.lmp !== undefined) {
      const at24 = view.lmp + 24 * WEEK;
      if (!tested.some((e) => e.time >= at24)) return "due_dipsi_24";
    }
  }
  if (visit === "anc" && slug === "mch-birth-plan" && ga !== undefined)
    return ga >= 28 && !ofSlug(entries, slug).length
      ? "due_birth_plan"
      : undefined;
  return undefined;
}

export function visitPlan(
  visit: Visit,
  entries: FormEntry[],
  encounterId: string | undefined,
  dateOfBirth: number | undefined,
  now = Date.now(),
): VisitPlan {
  const pregnancyStages: Visit[] = ["anc", "labour", "birth", "pnc"];
  const pregnancy = pregnancyStages.includes(visit)
    ? pregnancyView(entries, now)
    : undefined;
  const since = pregnancy?.lmp ?? 0;

  const steps: Step[] = STEPS[visit].map((def) => {
    const mine = ofSlug(entries, def.slug).filter(
      (e) => !pregnancy || e.time >= since,
    );
    const latest = last(mine);
    const here = encounterId
      ? mine.some((e) => e.encounter === encounterId)
      : false;
    const state: StepState = here
      ? "done"
      : def.once && latest
        ? "recorded"
        : "todo";
    return {
      ...def,
      state,
      lastAt: latest?.time,
      due:
        state === "todo"
          ? dueReason(visit, def.slug, pregnancy, entries)
          : undefined,
    };
  });

  // After the postnatal period (6 weeks), the postnatal forms are a record, not a to-do.
  if (
    visit === "pnc" &&
    pregnancy?.daysSinceBirth !== undefined &&
    pregnancy.daysSinceBirth > 49
  )
    for (const step of steps)
      if (step.state === "todo" && step.lastAt !== undefined) {
        step.state = "recorded";
        step.due = undefined;
      }

  const plan: VisitPlan = {
    steps,
    done: steps.filter((s) => s.state === "done").length,
    needed: steps.filter((s) => s.state !== "recorded").length,
    pregnancy,
  };

  if (visit === "anc" && pregnancy?.stage === "pregnant") {
    const next = pregnancy.anc.find(
      (s) => s.state === "due" || s.state === "upcoming",
    );
    plan.next =
      pregnancy.trimester && pregnancy.trimester > 1
        ? {
            key: "next_pmsma",
            values: { date: nextPmsmaDay(now) },
          }
        : next
          ? { key: "next_anc", values: { window: next.label } }
          : undefined;
  }
  if (visit === "pnc" && pregnancy?.stage === "postnatal") {
    const next = pregnancy.pnc.find(
      (s) => s.state === "due" || s.state === "upcoming",
    );
    plan.next = next
      ? { key: "next_pnc", values: { visit: next.label } }
      : { key: "pnc_complete", values: {} };
  }
  if (dateOfBirth !== undefined) {
    const days = Math.floor((now - dateOfBirth) / DAY);
    if (visit === "newborn" || visit === "kmc") {
      const day = HBNC_DAYS.find((d) => d >= days);
      plan.next = day
        ? { key: "next_hbnc", values: { day } }
        : { key: "hbnc_complete", values: {} };
    } else if (["well_child", "sick_child", "nutrition"].includes(visit)) {
      const months = days / 30.44;
      const month = HBYC_MONTHS.find((m) => m > months);
      plan.next = month
        ? { key: "next_hbyc", values: { month } }
        : { key: "hbyc_complete", values: {} };
    }
  }
  return plan;
}

/** "4 d", "7 mo", "2 y 3 mo": a child's age for the summary line. */
export function ageLabel(dateOfBirth: number, now = Date.now()): string {
  const days = Math.floor((now - dateOfBirth) / DAY);
  if (days < 60) return `${days} d`;
  const months = Math.floor(days / 30.44);
  if (months < 24) return `${months} mo`;
  return `${Math.floor(months / 12)} y ${months % 12} mo`;
}
