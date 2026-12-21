import { useEffect } from "react";

import { useTranslation } from "@/hooks/useTranslation";
import { alertsFor, type LcgPoint } from "@/lib/lcg";
import type { GroupBuilderProps, GroupInputProps } from "@/types/host";

import { FieldInput, FixedSchemaBuilder } from "./fields";
import { numberOf, setField, textOf, valueOf } from "./values";

/** The guide's sections, in the order of the WHO form. */
const SECTIONS: [string, string[]][] = [
  ["lcg_section_time", ["lcg_time"]],
  [
    "lcg_section_support",
    ["companion", "pain_relief", "oral_fluid", "posture"],
  ],
  [
    "lcg_section_baby",
    [
      "fhr",
      "fhr_deceleration",
      "amniotic_fluid",
      "fetal_position",
      "caput",
      "moulding",
    ],
  ],
  [
    "lcg_section_woman",
    ["pulse", "sbp", "dbp", "temperature", "urine_protein"],
  ],
  [
    "lcg_section_progress",
    ["contractions_10min", "contraction_duration", "cervix_cm", "descent"],
  ],
  ["lcg_section_medication", ["oxytocin", "medicine"]],
  ["lcg_section_decision", ["assessment", "plan"]],
];

/** One Labour Care Guide time point, with the guide's alerts as you type. */
export function LabourCareGuideGroup({
  fields,
  onChange,
  disabled,
}: GroupInputProps) {
  const { t } = useTranslation();
  const time = valueOf(fields.lcg_time);

  // A new entry starts at the current time.
  useEffect(() => {
    if (!disabled && fields.lcg_time && time === undefined)
      setField(onChange, "lcg_time", { type: "dateTime", value: new Date() });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const point: LcgPoint = {
    time: Date.now(),
    fhr: numberOf(fields.fhr),
    deceleration: textOf(fields.fhr_deceleration),
    fluid: textOf(fields.amniotic_fluid),
    contractions: numberOf(fields.contractions_10min),
    pulse: numberOf(fields.pulse),
    sbp: numberOf(fields.sbp),
    dbp: numberOf(fields.dbp),
    temperature: numberOf(fields.temperature),
    cervix: numberOf(fields.cervix_cm),
  };
  const alerts = alertsFor(point, []);
  const alertFor = (key: string) => {
    const map: Record<string, keyof LcgPoint> = {
      fhr: "fhr",
      fhr_deceleration: "deceleration",
      amniotic_fluid: "fluid",
      contractions_10min: "contractions",
      pulse: "pulse",
      sbp: "sbp",
      dbp: "sbp",
      temperature: "temperature",
    };
    return alerts.find((a) => a.field === map[key])?.message;
  };

  return (
    <div className="care-mch-fe cm-lcg">
      {alerts.length > 0 && (
        <div className="cm-banner cm-banner-danger" role="alert">
          <strong>{t("lcg_alert_entry")}</strong> {t("lcg_alert_entry_hint")}
        </div>
      )}
      {SECTIONS.map(([section, keys]) => (
        <fieldset key={section} className="cm-fieldset">
          <legend>{t(section)}</legend>
          <div className="cm-fields">
            {keys.map((key) => (
              <FieldInput
                key={key}
                name={key}
                field={fields[key]}
                onChange={onChange}
                disabled={disabled}
                alert={alertFor(key)}
              />
            ))}
          </div>
        </fieldset>
      ))}
    </div>
  );
}

export function LabourCareGuideBuilder(_: GroupBuilderProps) {
  const { t } = useTranslation();
  return <FixedSchemaBuilder text={t("lcg_builder")} />;
}
