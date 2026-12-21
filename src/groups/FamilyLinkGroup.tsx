import { useState } from "react";

import { useTranslation } from "@/hooks/useTranslation";
import { searchByPhone, type PatientMatch } from "@/lib/api";
import type { GroupBuilderProps, GroupInputProps } from "@/types/host";

import { FieldInput, FixedSchemaBuilder } from "./fields";
import { setField, textOf } from "./values";

/** Pick the linked record by phone number instead of typing an id. */
export function FamilyLinkGroup({
  fields,
  onChange,
  disabled,
}: GroupInputProps) {
  const { t } = useTranslation();
  const [phone, setPhone] = useState("+91");
  const [matches, setMatches] = useState<PatientMatch[]>();
  const [error, setError] = useState<string>();
  const chosen = textOf(fields.patient_name);

  const search = async () => {
    setError(undefined);
    try {
      setMatches((await searchByPhone(phone)).results);
    } catch (e) {
      setError(String(e));
    }
  };
  const choose = (m: PatientMatch) => {
    onChange({
      patient_id: { values: [{ type: "string", value: m.id }] },
      patient_name: { values: [{ type: "string", value: m.name }] },
      active: { values: [{ type: "boolean", value: true }] },
    });
    setMatches(undefined);
  };

  return (
    <div className="care-mch-fe cm-stack">
      <FieldInput
        name="relation"
        field={fields.relation}
        onChange={onChange}
        disabled={disabled}
      />
      <div className="cm-field">
        <label htmlFor="cm-family-phone">{t("linked_record")}</label>
        {chosen ? (
          <div className="cm-row">
            <span className="cm-strong">{chosen}</span>
            {!disabled && (
              <button
                type="button"
                className="cm-button cm-button-ghost"
                onClick={() =>
                  onChange({
                    patient_id: { values: [] },
                    patient_name: { values: [] },
                  })
                }
              >
                {t("change")}
              </button>
            )}
          </div>
        ) : (
          <div className="cm-row">
            <input
              id="cm-family-phone"
              value={phone}
              disabled={disabled}
              onChange={(e) => setPhone(e.target.value)}
            />
            <button
              type="button"
              className="cm-button"
              disabled={disabled}
              onClick={search}
            >
              {t("search")}
            </button>
          </div>
        )}
        {matches?.length === 0 && <p className="cm-muted">{t("no_matches")}</p>}
        {matches && matches.length > 0 && (
          <ul className="cm-matches">
            {matches.map((m) => (
              <li key={m.id}>
                <span>{m.name}</span>
                <button
                  type="button"
                  className="cm-button cm-button-ghost"
                  onClick={() => choose(m)}
                >
                  {t("choose")}
                </button>
              </li>
            ))}
          </ul>
        )}
        {error && <p className="cm-error">{error}</p>}
      </div>
      <FieldInput
        name="active"
        field={fields.active}
        onChange={onChange}
        disabled={disabled}
      />
      {fields.active &&
        textOf(fields.active) === undefined &&
        !disabled &&
        chosen && (
          <button
            type="button"
            className="cm-button cm-button-ghost"
            onClick={() =>
              setField(onChange, "active", { type: "boolean", value: true })
            }
          >
            {t("mark_active")}
          </button>
        )}
    </div>
  );
}

export function FamilyLinkBuilder(_: GroupBuilderProps) {
  const { t } = useTranslation();
  return <FixedSchemaBuilder text={t("family_builder")} />;
}
