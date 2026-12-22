import { Fact } from "@/components/Fact";
import { Frame, Loaded } from "@/components/Frame";
import { useLoad } from "@/hooks/useLoad";
import { useTranslation, type Translate } from "@/hooks/useTranslation";
import { loadEntries, loadPatient } from "@/lib/api";
import { formatAge, formatDate, formatShort } from "@/lib/format";
import {
  VISIT_FORMS,
  VISITS,
  visitPlan,
  type Step,
  type Visit,
  type VisitPlan,
} from "@/lib/visit";
import type { PluginPatientWidgetProps } from "@/types/host";

const CHILD_VISITS: Visit[] = [
  "newborn",
  "kmc",
  "well_child",
  "sick_child",
  "nutrition",
];

function formHref(
  props: PluginPatientWidgetProps,
  slug: string,
  returnPage: string | undefined,
) {
  const { facilityId, patientId, encounterId } = props;
  if (!facilityId || !encounterId || props.readOnly) return undefined;
  const query = returnPage
    ? `?return_page=${encodeURIComponent(returnPage)}`
    : "";
  return `/facility/${facilityId}/patient/${patientId}/encounter/${encounterId}/questionnaire/${slug}${query}`;
}

function StepRow({
  step,
  href,
  t,
}: {
  step: Step;
  href?: string;
  t: Translate;
}) {
  const status =
    step.state === "done"
      ? t("step_done_here")
      : step.lastAt !== undefined
        ? t("step_last", { date: formatShort(step.lastAt) })
        : t("step_not_yet");
  return (
    <li className={`cm-step cm-step-${step.state}`}>
      <span className="cm-step-mark" aria-hidden>
        {step.state === "done" ? "✓" : step.state === "recorded" ? "•" : ""}
      </span>
      <span className="cm-step-body">
        <span className="cm-step-label">{t(step.label)}</span>
        <span className="cm-step-meta">
          {status}
          {step.due && <span className="cm-step-due"> · {t(step.due)}</span>}
        </span>
      </span>
      {href && step.state !== "done" && (
        <a
          className={
            step.state === "todo" ? "cm-button" : "cm-button cm-button-ghost"
          }
          href={href}
        >
          {step.state === "todo" ? t("step_fill") : t("step_update")}
        </a>
      )}
    </li>
  );
}

function Summary({
  visit,
  plan,
  dob,
  t,
}: {
  visit: Visit;
  plan: VisitPlan;
  dob?: string | null;
  t: Translate;
}) {
  // Pregnancy facts live on the pregnancy timeline beside this widget.
  const facts: [string, string, boolean?][] = [];
  if (CHILD_VISITS.includes(visit) && dob)
    facts.push([t("age"), formatAge(dob) ?? "—", true]);
  if (plan.needed > 0)
    facts.push([
      t("this_visit"),
      `${plan.done} / ${plan.needed}`,
      !facts.length,
    ]);
  return (
    <div className="cm-facts">
      {facts.map(([label, value, strong]) => (
        <Fact key={label} label={label} value={value} strong={strong} />
      ))}
    </div>
  );
}

/**
 * The visit at a glance: where she or the child is on the Indian schedule,
 * the forms this visit needs, which are done, and a button to fill the rest.
 */
export default function VisitPlanWidget(props: PluginPatientWidgetProps) {
  const { patientId, encounterId, title, config } = props;
  const { t } = useTranslation();
  const visit = (
    VISITS.includes(config?.visit as Visit) ? config.visit : "anc"
  ) as Visit;
  const returnPage =
    typeof config?.return_page === "string" ? config.return_page : undefined;
  const [load] = useLoad(
    async (signal) => {
      const [entries, patient] = await Promise.all([
        loadEntries(patientId, VISIT_FORMS, signal),
        loadPatient(patientId, signal).catch(() => undefined),
      ]);
      return { entries, patient };
    },
    [patientId],
  );
  return (
    <Frame title={title || t(`visit_${visit}`)}>
      <Loaded load={load}>
        {({ entries, patient }) => {
          const dob = patient?.date_of_birth
            ? Date.parse(`${patient.date_of_birth}T00:00:00`)
            : undefined;
          const plan = visitPlan(visit, entries, encounterId, dob);
          const next = plan.next;
          return (
            <div className="cm-stack">
              <Summary
                visit={visit}
                plan={plan}
                dob={patient?.date_of_birth}
                t={t}
              />
              <ol className="cm-steps">
                {plan.steps.map((step) => (
                  <StepRow
                    key={step.slug}
                    step={step}
                    href={formHref(props, step.slug, returnPage)}
                    t={t}
                  />
                ))}
              </ol>
              {next && (
                <p className="cm-next">
                  {t(next.key, {
                    ...next.values,
                    date:
                      typeof next.values.date === "number"
                        ? formatDate(next.values.date)
                        : undefined,
                  })}
                </p>
              )}
            </div>
          );
        }}
      </Loaded>
    </Frame>
  );
}
