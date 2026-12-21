import { readFileSync } from "node:fs";
import { createEncounterWorkspaceSchema } from "@/types/workspace/encounterWorkspace";
import * as S from "@/types/workspace/widgetConfigSchemas";
const map: Record<string, any> = {
  vitals: S.vitalsConfigSchema, observation_chart: S.observationChartConfigSchema,
  questionnaire_responses: S.responsesConfigSchema, current_medications: S.currentMedicationsConfigSchema,
  recent_encounters: S.recentEncountersConfigSchema, service_requests: S.serviceRequestsConfigSchema,
  referrals: S.referralsConfigSchema, detected_issues: S.detectedIssuesConfigSchema,
  encounter_summary: S.encounterSummaryConfigSchema, outstanding_orders: S.outstandingOrdersConfigSchema,
};
const ws = JSON.parse(readFileSync(process.argv[2], "utf8"));
let bad = 0, n = 0;
for (const w of ws) {
  const r = createEncounterWorkspaceSchema([], undefined).safeParse(w.template);
  if (!r.success) { bad++; console.log("STRUCT", w.name, JSON.stringify(r.error.issues, null, 1)); }
  for (const pages of [w.template.pages, w.template.history_pages ?? []])
    for (const p of pages) if (p.kind === "custom") for (const c of p.columns) for (const wd of c.widgets) {
      n++;
      if (!(wd.type in map) && !S.ENCOUNTER_WIDGET_TYPES.includes(wd.type) && !wd.type.includes(".")) { bad++; console.log("UNKNOWN", wd.type); }
      if (wd.config && map[wd.type]) { const c2 = map[wd.type].safeParse(wd.config); if (!c2.success) { bad++; console.log("CONFIG", w.name, p.key, wd.type, JSON.stringify(c2.error.issues)); } }
      else if (wd.config && S.ENCOUNTER_WIDGET_TYPES.includes(wd.type)) { bad++; console.log("NOCONFIG-ALLOWED", wd.type); }
    }
}
console.log(`${ws.length} workspaces, ${n} widgets, ${bad} problems`);
