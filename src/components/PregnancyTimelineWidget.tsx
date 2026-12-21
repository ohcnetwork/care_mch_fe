import { Fact } from "@/components/Fact";
import { Frame, Loaded } from "@/components/Frame";
import { useLoad } from "@/hooks/useLoad";
import { useTranslation } from "@/hooks/useTranslation";
import { loadEntries } from "@/lib/api";
import { formatDate, formatShort } from "@/lib/format";
import { ANC_WEEKS, pregnancyView, type Slot } from "@/lib/pregnancy";
import type { PluginPatientWidgetProps } from "@/types/host";

const TIMELINE_FORMS = [
  "mch-anc-registration",
  "mch-anc-contact",
  "mch-birth-record",
  "mch-pnc-mother",
];

function Slots({
  slots,
  label,
}: {
  slots: Slot[];
  label: (s: Slot) => string;
}) {
  const { t } = useTranslation();
  return (
    <ol className="cm-slots">
      {slots.map((slot) => (
        <li key={slot.label} className={`cm-slot cm-slot-${slot.state}`}>
          <span className="cm-dot" aria-hidden />
          <span className="cm-slot-label">{label(slot)}</span>
          <span className="cm-slot-state">
            {slot.state === "done"
              ? formatShort(slot.doneAt)
              : t(`slot_${slot.state}`)}
          </span>
        </li>
      ))}
    </ol>
  );
}

/** Where she is in pregnancy or after birth, against the WHO contact schedules. */
export default function PregnancyTimelineWidget({
  patientId,
  title,
}: PluginPatientWidgetProps) {
  const { t } = useTranslation();
  const [load] = useLoad(
    (signal) => loadEntries(patientId, TIMELINE_FORMS, signal),
    [patientId],
  );
  return (
    <Frame title={title || t("timeline_title")}>
      <Loaded load={load}>
        {(entries) => {
          const view = pregnancyView(entries);
          if (view.stage === "none")
            return <p className="cm-muted">{t("timeline_none")}</p>;
          const done = view.anc.filter((s) => s.state === "done").length;
          const missed = view.anc.filter((s) => s.state === "missed").length;
          return (
            <div className="cm-stack">
              <div className="cm-facts">
                {view.stage === "pregnant" ? (
                  <>
                    <Fact
                      label={t("gestation")}
                      value={
                        view.gaWeeks === undefined
                          ? "—"
                          : `${view.gaWeeks}w ${view.gaDays}d`
                      }
                      strong
                    />
                    <Fact
                      label={t("trimester")}
                      value={
                        view.trimester ? t(`trimester_${view.trimester}`) : "—"
                      }
                    />
                  </>
                ) : (
                  <>
                    <Fact
                      label={t("born")}
                      value={formatDate(view.birth?.time)}
                      strong
                    />
                    <Fact
                      label={t("days_after_birth")}
                      value={String(view.daysSinceBirth)}
                    />
                    {view.birth?.mode && (
                      <Fact label={t("mode")} value={view.birth.mode} />
                    )}
                  </>
                )}
                <Fact label={t("edd")} value={formatDate(view.edd)} />
                <Fact
                  label={t("anc_contacts")}
                  value={`${view.contacts} / 8`}
                />
              </div>
              <div>
                <h4 className="cm-subtitle">
                  {t("anc_schedule")}
                  <span className="cm-muted">
                    {" "}
                    · {t("anc_summary", { done, missed })}
                  </span>
                </h4>
                <Slots
                  slots={view.anc}
                  label={(s) => t("week_n", { n: s.at })}
                />
                <p className="cm-hint">
                  {t("anc_hint", { weeks: ANC_WEEKS.join(", ") })}
                </p>
              </div>
              {view.stage === "postnatal" && (
                <div>
                  <h4 className="cm-subtitle">{t("pnc_schedule")}</h4>
                  <Slots slots={view.pnc} label={(s) => t(`pnc_${s.at}`)} />
                  <p className="cm-hint">{t("pnc_hint")}</p>
                </div>
              )}
            </div>
          );
        }}
      </Loaded>
    </Frame>
  );
}
