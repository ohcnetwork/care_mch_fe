import { lazy } from "react";
import { getI18n } from "react-i18next";

import en from "../public/locale/en.json";
import { FamilyLinkBuilder, FamilyLinkGroup } from "./groups/FamilyLinkGroup";
import {
  LabourCareGuideBuilder,
  LabourCareGuideGroup,
} from "./groups/LabourCareGuideGroup";
import schemas from "./groups/schemas.json";
import { NAMESPACE } from "./hooks/useTranslation";
import type { GroupQuestionDefinition, PluginManifest } from "./types/host";

// English labels for the workspace and form editors until CARE loads the namespace.
getI18n()?.addResourceBundle("en", NAMESPACE, en, true, false);

const label = (key: string) => `${NAMESPACE}:${key}`;
const noConfig = {
  type: "object",
  additionalProperties: false,
  properties: {},
};

const manifest: PluginManifest = {
  plugin: NAMESPACE,
  encounterWidgets: {
    visit_plan: {
      component: lazy(() => import("./components/VisitPlanWidget")),
      title: label("visit_title"),
      description: label("visit_description"),
      supportsPatientHistory: true,
      configSchema: {
        type: "object",
        additionalProperties: false,
        properties: {
          visit: {
            type: "string",
            title: label("config_visit"),
            enum: [
              "anc",
              "labour",
              "birth",
              "pnc",
              "newborn",
              "kmc",
              "well_child",
              "sick_child",
              "nutrition",
            ],
          },
          return_page: {
            type: "string",
            title: label("config_return_page"),
          },
        },
      },
    },
    pregnancy_timeline: {
      component: lazy(() => import("./components/PregnancyTimelineWidget")),
      title: label("timeline_title"),
      description: label("timeline_description"),
      supportsPatientHistory: true,
      configSchema: noConfig,
    },
    labour_care_guide: {
      component: lazy(() => import("./components/LabourCareGuideWidget")),
      title: label("lcg_title"),
      description: label("lcg_description"),
      supportsPatientHistory: true,
      configSchema: noConfig,
    },
    risk_tags: {
      component: lazy(() => import("./components/RiskTagsWidget")),
      title: label("risk_title"),
      description: label("risk_description"),
      supportsPatientHistory: true,
      configSchema: {
        type: "object",
        additionalProperties: false,
        properties: {
          categories: {
            type: "array",
            title: label("config_categories"),
            items: { type: "string" },
            uniqueItems: true,
          },
        },
      },
    },
    mother_baby: {
      component: lazy(() => import("./components/MotherBabyWidget")),
      title: label("family_title"),
      description: label("family_description"),
      supportsPatientHistory: true,
      configSchema: noConfig,
    },
  },
  // Plugin entry UIs for groups of ordinary questions: the answers stay core
  // questionnaire answers and observations; only the input is the plugin's.
  registeredQuestionGroups: [
    {
      type: "care_mch_fe.labour_care_guide",
      label: en.lcg_group_label,
      subjects: ["encounter"],
      schema: schemas.labour_care_guide as GroupQuestionDefinition[],
      builder: LabourCareGuideBuilder,
      component: LabourCareGuideGroup,
    },
    {
      type: "care_mch_fe.family_link",
      label: en.family_group_label,
      subjects: ["patient"],
      schema: schemas.family_link as GroupQuestionDefinition[],
      builder: FamilyLinkBuilder,
      component: FamilyLinkGroup,
    },
  ],
};

export default manifest;
