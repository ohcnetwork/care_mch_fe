import { Frame, Loaded } from "@/components/Frame";
import { useLoad } from "@/hooks/useLoad";
import { useTranslation } from "@/hooks/useTranslation";
import { loadPatientRecord, type Tag } from "@/lib/api";
import type { PluginPatientWidgetProps } from "@/types/host";

/**
 * The patient's clinical tags, most urgent first. The MCH forms' submit
 * actions apply them (pre-eclampsia risk, PPH, SAM…), so this is the risk
 * list the forms keep up to date.
 */
export default function RiskTagsWidget({
  patientId,
  facilityId,
  title,
  config,
}: PluginPatientWidgetProps) {
  const { t } = useTranslation();
  const [load] = useLoad(
    (signal) => loadPatientRecord(patientId, signal, facilityId),
    [patientId, facilityId],
  );
  const categories = Array.isArray(config.categories)
    ? (config.categories as string[])
    : ["clinical"];
  return (
    <Frame title={title || t("risk_title")}>
      <Loaded load={load}>
        {(patient) => {
          const tags: Tag[] = [
            ...(patient.facility_tags ?? []),
            ...(patient.instance_tags ?? []),
          ]
            .filter((tag) => !tag.category || categories.includes(tag.category))
            .sort((a, b) => (a.priority ?? 100) - (b.priority ?? 100));
          if (!tags.length) return <p className="cm-muted">{t("risk_none")}</p>;
          return (
            <ul className="cm-tags">
              {tags.map((tag) => (
                <li
                  key={tag.id}
                  className="cm-tag"
                  style={{ borderLeftColor: tag.metadata?.color || undefined }}
                >
                  <span className="cm-strong">{tag.display}</span>
                  {tag.description && (
                    <span className="cm-muted">{tag.description}</span>
                  )}
                </li>
              ))}
            </ul>
          );
        }}
      </Loaded>
      <p className="cm-hint">{t("risk_hint")}</p>
    </Frame>
  );
}
