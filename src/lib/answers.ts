import type { Answer, FormEntry } from "./api";

export const DAY = 86_400_000;
export const WEEK = 7 * DAY;

export const list = (a: Answer | undefined): string[] =>
  a === undefined ? [] : Array.isArray(a) ? a : [a];

export const first = (a: Answer | undefined) => list(a)[0];

export function num(a: Answer | undefined): number | undefined {
  const v = first(a);
  if (v === undefined || v.trim() === "") return undefined;
  const n = Number(v);
  return Number.isFinite(n) ? n : undefined;
}

export const yes = (a: Answer | undefined) => first(a) === "true";

/** Listed values other than "None". */
export const present = (a: Answer | undefined) =>
  list(a).filter((v) => v && v !== "None");

/** A date or date-time answer in ms; a bare date is local midnight. */
export function time(a: Answer | undefined): number | undefined {
  const v = first(a);
  if (!v) return undefined;
  const t = Date.parse(/^\d{4}-\d{2}-\d{2}$/.test(v) ? `${v}T00:00:00` : v);
  return Number.isFinite(t) ? t : undefined;
}

export const ofSlug = (entries: FormEntry[], slug: string) =>
  entries.filter((e) => e.slug === slug);

export const last = <T>(items: T[]): T | undefined => items[items.length - 1];

/** Numeric readings of one answer across some forms, oldest first. */
export function series(entries: FormEntry[], slugs: string[], linkId: string) {
  return entries
    .filter((e) => slugs.includes(e.slug))
    .map((e) => ({ time: e.time, value: num(e.answers[linkId]) }))
    .filter((r): r is { time: number; value: number } => r.value !== undefined);
}

/** The latest numeric reading of one answer across some forms. */
export const latest = (entries: FormEntry[], slugs: string[], linkId: string) =>
  last(series(entries, slugs, linkId));

const ordinal = (v: string | undefined) =>
  v === undefined ? -1 : ["Nil", "Trace", "1+", "2+", "3+"].indexOf(v);

/** Dipstick urine protein of 1+ or more. */
export const proteinuria = (v: string | undefined) => ordinal(v) >= 2;
