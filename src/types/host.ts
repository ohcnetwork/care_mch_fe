/**
 * The parts of the CARE host contract this plugin uses. Keep in sync with
 * care_fe/src/pluginTypes.ts (`PluginManifest`, `PluginPatientWidgetProps`,
 * `PluginEncounterWidgetDefinition`, `AppRoutes`) and NavigationLink.
 */
import type { ComponentType, LazyExoticComponent, ReactNode } from "react";

export type Gender = "male" | "female" | "non_binary" | "transgender";

export interface Patient {
  id: string;
  name?: string;
  gender?: Gender;
  /** "YYYY-MM-DD"; absent when only the year of birth is known. */
  date_of_birth?: string | null;
}

export interface Encounter {
  id: string;
  patient: Patient;
  status?: string;
  encounter_class?: string;
}

/** Patient history pages have no selected encounter. */
export interface PluginPatientWidgetProps {
  patientId: string;
  encounterId?: string;
  encounter?: Encounter;
  facilityId?: string;
  title?: string;
  config: Record<string, unknown>;
  readOnly: boolean;
}

type WidgetComponent =
  | ComponentType<PluginPatientWidgetProps>
  | LazyExoticComponent<ComponentType<PluginPatientWidgetProps>>;

export interface PluginWidgetDefinition {
  component: WidgetComponent;
  /** JSON Schema (2020-12) object for the workspace settings editor. */
  configSchema: Record<string, unknown>;
  /** Plain English or an "<app name>:<key>" translation key. */
  title?: string;
  description?: string;
  supportsPatientHistory: true;
}

/** A facility sidebar link; the host puts `/facility/<id>/` before `url`. */
export interface NavigationLink {
  id: string;
  name: string;
  url: string;
  icon?: ReactNode;
  section?: string | null;
}

export interface PluginManifest {
  plugin: string;
  routes?: Record<string, (params: Record<string, string>) => ReactNode>;
  navItems?: NavigationLink[];
  encounterWidgets?: Record<string, PluginWidgetDefinition>;
  registeredQuestionGroups?: readonly RegisteredGroupDefinition[];
}

// ---- Registered question groups (care_fe QuestionnaireV2/groups/registry.ts) --

export interface QuestionOption {
  value: string;
  display?: string;
}

export interface Question {
  id: string;
  link_id: string;
  text: string;
  type: string;
  required?: boolean;
  repeats?: boolean;
  unit?: { code: string; display?: string; system?: string };
  answer_option?: QuestionOption[];
  questions?: Question[];
  structured_type?: string | null;
}

export type ResponseValue = {
  type: string;
  value?: string | number | boolean | Date;
  unit?: { code: string; display?: string; system?: string };
};

export interface QuestionnaireResponse {
  question_id: string;
  link_id: string;
  structured_type: string | null;
  values: ResponseValue[];
  note?: string;
}

export interface GroupField {
  question: Question;
  response: QuestionnaireResponse;
  disabled: boolean;
  hidden: boolean;
  errors: readonly { msg?: string; type?: string }[];
}

export type GroupChange = (
  updates: Record<string, Partial<QuestionnaireResponse>>,
) => void;

export interface GroupInputProps {
  question: Question;
  fields: Record<string, GroupField | null>;
  onChange: GroupChange;
  rows: unknown[];
  addRow: (updates?: Record<string, Partial<QuestionnaireResponse>>) => void;
  disabled: boolean;
}

export interface GroupBuilderProps {
  question: Question;
  onChange: (patch: Partial<Question>) => void;
}

/** A group field: an ordinary question, its link id local to the group. */
export interface GroupQuestionDefinition {
  link_id: string;
  text: string;
  type: string;
  required?: boolean;
  repeats?: boolean;
  code?: { system: string; code: string; display?: string };
  unit?: { system: string; code: string; display?: string };
  is_observation?: boolean;
  collect_time?: boolean;
  answer_option?: QuestionOption[];
}

export interface RegisteredGroupDefinition {
  type: `${string}.${string}`;
  label: string;
  subjects: readonly ("patient" | "encounter")[];
  repeats?: boolean;
  schema: readonly GroupQuestionDefinition[];
  builder: ComponentType<GroupBuilderProps>;
  component: ComponentType<GroupInputProps>;
}
