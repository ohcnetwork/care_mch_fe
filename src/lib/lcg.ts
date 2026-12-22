/**
 * The partograph as used in India (MoHFW SBA guidelines, LaQshya): one row
 * per assessment, the alert line from 4 cm at 1 cm an hour and the action
 * line 4 hours to its right. A value outside the thresholds asks for action.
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

/** Active labour starts at this dilatation on the partograph. */
export const ACTIVE_PHASE_CM = 4;
/** The action line runs this many hours to the right of the alert line. */
export const ACTION_LINE_HOURS = 4;

/** Where the alert line starts: the first assessment at 4 cm or more. */
export function alertLineStart(points: LcgPoint[]): LcgPoint | undefined {
  return points.find(
    (q) => q.cervix !== undefined && q.cervix >= ACTIVE_PHASE_CM,
  );
}

/** Dilatation the alert line expects at `time` (1 cm an hour). */
export function alertLineAt(start: LcgPoint, time: number): number {
  return start.cervix! + (time - start.time) / 3_600_000;
}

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
  if (p.fhr !== undefined && (p.fhr < 120 || p.fhr > 160))
    alerts.push({
      field: "fhr",
      message: `Fetal heart rate ${p.fhr}/min (normal 120 to 160)`,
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

  // Progress: dilatation against the alert and action lines (from 4 cm).
  const start = alertLineStart([...before, p]);
  if (start && p.cervix !== undefined && p.cervix < 10 && p !== start) {
    // Half a centimetre of slack for charting times that are a little late.
    const expected = alertLineAt(start, p.time) - 0.5;
    if (p.cervix < expected - ACTION_LINE_HOURS)
      alerts.push({
        field: "cervix",
        message: `${p.cervix} cm: crossed the action line`,
      });
    else if (p.cervix < expected)
      alerts.push({
        field: "cervix",
        message: `${p.cervix} cm: crossed the alert line`,
      });
  }
  return alerts;
}
