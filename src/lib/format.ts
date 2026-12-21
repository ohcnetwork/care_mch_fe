const dateFmt = new Intl.DateTimeFormat(undefined, {
  day: "numeric",
  month: "short",
  year: "numeric",
});
const shortFmt = new Intl.DateTimeFormat(undefined, {
  day: "numeric",
  month: "short",
});
const timeFmt = new Intl.DateTimeFormat(undefined, {
  hour: "2-digit",
  minute: "2-digit",
});

export const formatDate = (t: number | undefined) =>
  t === undefined ? "—" : dateFmt.format(t);
export const formatShort = (t: number | undefined) =>
  t === undefined ? "—" : shortFmt.format(t);
export const formatTime = (t: number) => timeFmt.format(t);

/** Age as "4 days", "10 months" or "29 years". */
export function formatAge(dob: string | null | undefined, now = Date.now()) {
  if (!dob) return undefined;
  const born = Date.parse(`${dob}T00:00:00`);
  if (!Number.isFinite(born)) return undefined;
  const days = Math.floor((now - born) / 86_400_000);
  if (days < 0) return undefined;
  if (days < 61) return `${days} day${days === 1 ? "" : "s"}`;
  const months = Math.floor(days / 30.4375);
  if (months < 24) return `${months} months`;
  return `${Math.floor(months / 12)} years`;
}
