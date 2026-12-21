import type { GroupChange, GroupField, ResponseValue } from "@/types/host";

/** The first answer of a group field, as a plain value. */
export function valueOf(
  field: GroupField | null | undefined,
): string | number | boolean | Date | undefined {
  return field?.response.values[0]?.value;
}

export function numberOf(field: GroupField | null | undefined) {
  const v = valueOf(field);
  const n = typeof v === "number" ? v : Number(v);
  return v === undefined || v === "" || !Number.isFinite(n) ? undefined : n;
}

export function textOf(field: GroupField | null | undefined) {
  const v = valueOf(field);
  return v === undefined ? undefined : String(v);
}

/** Set one field's answer (undefined clears it). */
export function setField(
  onChange: GroupChange,
  key: string,
  value: ResponseValue | undefined,
) {
  onChange({ [key]: { values: value ? [value] : [] } });
}
