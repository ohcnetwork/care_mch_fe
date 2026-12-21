/**
 * WHO Labour Care Guide (2020): one row per assessment and the alert
 * thresholds printed on the guide. A value outside them asks for action.
 */
import type { FormEntry } from "./api";
import { first, num, ofSlug, time } from "./answers";

export interface LcgPoint {
  time: number;
  cervix?: number;
  fhr?: number;
  deceleration?: string;
  fluid?: string;
  contractions?: number;
  duration?: number;
  pulse?: number;
  sbp?: number;
  dbp?: number;
  temperature?: number;
  descent?: string;
  assessment?: string;
  companion?: boolean;
  plan?: string;
}

export type Alert = { field: keyof LcgPoint; message: string };

/** Hours at one dilatation in active labour before the guide alerts. */
export const DILATATION_LIMIT_HOURS: Record<number, number> = {
  5: 6,
  6: 5,
  7: 3,
  8: 2.5,
  9: 2,
};

export function lcgPoints(entries: FormEntry[]): LcgPoint[] {
  return ofSlug(entries, "mch-labour-care-guide")
    .map((e) => {
      const a = e.answers;
      return {
        time: time(a.lcg_time) ?? e.time,
        cervix: num(a.cervix_cm),
        fhr: num(a.fhr),
        deceleration: first(a.fhr_deceleration),
        fluid: first(a.amniotic_fluid),
        contractions: num(a.contractions_10min),
        duration: num(a.contraction_duration),
        pulse: num(a.pulse),
        sbp: num(a.sbp),
        dbp: num(a.dbp),
        temperature: num(a.temperature),
        descent: first(a.descent),
        assessment: first(a.assessment),
        companion:
          a.companion === undefined ? undefined : a.companion === "true",
        plan: first(a.plan),
      };
    })
    .sort((x, y) => x.time - y.time);
}

/** The current labour: assessments since the last gap of more than a day. */
export function currentLabour(points: LcgPoint[]): LcgPoint[] {
  let start = 0;
  for (let i = 1; i < points.length; i++) {
    if (points[i].time - points[i - 1].time > 24 * 3_600_000) start = i;
  }
  return points.slice(start);
}

/** The guide's alerts for one assessment, given the ones before it. */
export function alertsFor(point: LcgPoint, before: LcgPoint[]): Alert[] {
  const alerts: Alert[] = [];
  const p = point;
  if (p.fhr !== undefined && (p.fhr < 110 || p.fhr >= 160))
    alerts.push({
      field: "fhr",
      message: `Fetal heart rate ${p.fhr}/min (normal 110 to 159)`,
    });
  if (p.deceleration === "Late")
    alerts.push({ field: "deceleration", message: "Late decelerations" });
  if (p.fluid === "Meconium" || p.fluid === "Blood-stained")
    alerts.push({ field: "fluid", message: `${p.fluid} liquor` });
  if (
    p.contractions !== undefined &&
    (p.contractions <= 2 || p.contractions > 5)
  )
    alerts.push({
      field: "contractions",
      message: `${p.contractions} contractions in 10 minutes (alert at 2 or fewer, or more than 5)`,
    });
  if (p.pulse !== undefined && (p.pulse < 60 || p.pulse >= 120))
    alerts.push({ field: "pulse", message: `Maternal pulse ${p.pulse}/min` });
  if ((p.sbp ?? 0) >= 140 || (p.dbp ?? 0) >= 90)
    alerts.push({
      field: "sbp",
      message: `BP ${p.sbp ?? "?"}/${p.dbp ?? "?"} mmHg`,
    });
  if (p.sbp !== undefined && p.sbp < 80)
    alerts.push({ field: "sbp", message: `Low BP ${p.sbp} mmHg` });
  if (
    p.temperature !== undefined &&
    (p.temperature >= 37.5 || p.temperature < 35)
  )
    alerts.push({
      field: "temperature",
      message: `Temperature ${p.temperature} °C`,
    });

  // Progress: hours spent at the current dilatation in active labour (5 cm+).
  if (p.cervix !== undefined && p.cervix >= 5 && p.cervix < 10) {
    const firstAtThis = [...before, p].find(
      (q) => q.cervix !== undefined && q.cervix >= p.cervix!,
    );
    const hours = firstAtThis ? (p.time - firstAtThis.time) / 3_600_000 : 0;
    const limit = DILATATION_LIMIT_HOURS[p.cervix];
    if (limit !== undefined && hours >= limit)
      alerts.push({
        field: "cervix",
        message: `${p.cervix} cm for ${hours.toFixed(1)} h (alert at ${limit} h)`,
      });
  }
  return alerts;
}
