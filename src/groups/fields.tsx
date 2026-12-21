import "../style/mch.css";

import type { GroupChange, GroupField } from "@/types/host";

import { setField, valueOf } from "./values";

const toLocalInput = (d: Date) => {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
};

/** An input for one ordinary group field, by its question type. */
export function FieldInput({
  name,
  field,
  onChange,
  disabled,
  alert,
}: {
  name: string;
  field: GroupField | null | undefined;
  onChange: GroupChange;
  disabled: boolean;
  alert?: string;
}) {
  if (!field || field.hidden) return null;
  const q = field.question;
  const off = disabled || field.disabled;
  const id = `cm-${q.id}`;
  const value = valueOf(field);
  const error = field.errors[0]?.msg;
  let input;
  if (q.type === "boolean") {
    input = (
      <input
        id={id}
        type="checkbox"
        checked={value === true || value === "true"}
        disabled={off}
        onChange={(e) =>
          setField(onChange, name, { type: "boolean", value: e.target.checked })
        }
      />
    );
  } else if (q.type === "choice") {
    input = (
      <select
        id={id}
        value={value === undefined ? "" : String(value)}
        disabled={off}
        onChange={(e) =>
          setField(
            onChange,
            name,
            e.target.value
              ? { type: "string", value: e.target.value }
              : undefined,
          )
        }
      >
        <option value="">—</option>
        {q.answer_option?.map((o) => (
          <option key={o.value} value={o.value}>
            {o.display ?? o.value}
          </option>
        ))}
      </select>
    );
  } else if (q.type === "integer" || q.type === "decimal") {
    input = (
      <input
        id={id}
        type="number"
        inputMode={q.type === "decimal" ? "decimal" : "numeric"}
        step={q.type === "decimal" ? "0.1" : "1"}
        value={value === undefined ? "" : String(value)}
        disabled={off}
        onChange={(e) => {
          const n = e.target.value === "" ? undefined : Number(e.target.value);
          setField(
            onChange,
            name,
            n === undefined || !Number.isFinite(n)
              ? undefined
              : { type: "number", value: n },
          );
        }}
      />
    );
  } else if (q.type === "dateTime") {
    const d =
      value instanceof Date
        ? value
        : value
          ? new Date(String(value))
          : undefined;
    input = (
      <input
        id={id}
        type="datetime-local"
        value={d && !isNaN(d.getTime()) ? toLocalInput(d) : ""}
        disabled={off}
        onChange={(e) =>
          setField(
            onChange,
            name,
            e.target.value
              ? { type: "dateTime", value: new Date(e.target.value) }
              : undefined,
          )
        }
      />
    );
  } else {
    input = (
      <input
        id={id}
        type="text"
        value={value === undefined ? "" : String(value)}
        disabled={off}
        onChange={(e) =>
          setField(
            onChange,
            name,
            e.target.value
              ? { type: "string", value: e.target.value }
              : undefined,
          )
        }
      />
    );
  }
  return (
    <div
      className={`cm-field${q.type === "boolean" ? " cm-field-check" : ""}${alert ? " cm-field-alert" : ""}`}
    >
      <label htmlFor={id}>
        {q.text}
        {q.required && <span aria-hidden> *</span>}
        {q.unit?.display && (
          <span className="cm-muted"> ({q.unit.display})</span>
        )}
      </label>
      {input}
      {alert && <span className="cm-field-note">{alert}</span>}
      {error && <span className="cm-error">{error}</span>}
    </div>
  );
}

/** The builder panel: these groups have a fixed schema, so it only explains them. */
export function FixedSchemaBuilder({ text }: { text: string }) {
  return <p className="care-mch-fe cm-hint">{text}</p>;
}
