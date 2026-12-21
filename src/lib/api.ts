import type { Patient } from "@/types/host";

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly body?: unknown,
  ) {
    super(`CARE API request failed (${status})`);
  }
}

type Params = Record<string, string | undefined>;

/** A request on CARE's API with the signed-in user's session. */
export async function request<T>(
  method: "GET" | "POST" | "DELETE",
  path: string,
  {
    params,
    body,
    signal,
  }: { params?: Params; body?: unknown; signal?: AbortSignal } = {},
): Promise<T> {
  if (typeof window.CARE_API_URL !== "string") {
    throw new Error("The CARE API URL is not set");
  }
  const headers = new Headers({ Accept: "application/json" });
  const token = localStorage.getItem("care_access_token");
  if (token) headers.set("Authorization", `Bearer ${token}`);
  if (body !== undefined) headers.set("Content-Type", "application/json");
  const query = new URLSearchParams(
    Object.entries(params ?? {}).filter(
      (e): e is [string, string] => e[1] !== undefined,
    ),
  ).toString();
  const response = await fetch(
    `${window.CARE_API_URL.replace(/\/$/, "")}${path}${query ? `?${query}` : ""}`,
    {
      method,
      headers,
      signal,
      body: body === undefined ? undefined : JSON.stringify(body),
    },
  );
  if (!response.ok) {
    let detail: unknown;
    try {
      detail = await response.json();
    } catch {
      detail = undefined;
    }
    throw new ApiError(response.status, detail);
  }
  return response.status === 204 ? (undefined as T) : response.json();
}

const id = encodeURIComponent;

export const loadPatient = (patientId: string, signal?: AbortSignal) =>
  request<Patient>("GET", `/api/v1/patient/${id(patientId)}/`, { signal });

// ---- Questionnaire responses -------------------------------------------------

export type Answer = string | string[];

/** One completed MCH form, its answers keyed by question link_id. */
export interface FormEntry {
  id: string;
  slug: string;
  title: string;
  /** When the form was filled, in ms. */
  time: number;
  encounter?: string | null;
  answers: Record<string, Answer>;
}

interface RawQuestion {
  id: string;
  link_id: string;
  questions?: RawQuestion[];
}

interface RawResponse {
  id: string;
  status: string;
  created_date: string;
  encounter?: string | null;
  questionnaire?: { slug?: string; title?: string; questions?: RawQuestion[] };
  responses?: { question_id: string; values?: { value?: unknown }[] }[];
}

function linkIds(
  questions: RawQuestion[] = [],
  into = new Map<string, string>(),
) {
  for (const q of questions) {
    into.set(q.id, q.link_id);
    if (q.questions) linkIds(q.questions, into);
  }
  return into;
}

/** A response from the list API as a {@link FormEntry}. Exported for tests. */
export function toEntry(raw: RawResponse, slug: string): FormEntry {
  const ids = linkIds(raw.questionnaire?.questions);
  const answers: Record<string, Answer> = {};
  for (const result of raw.responses ?? []) {
    const linkId = ids.get(result.question_id);
    if (!linkId) continue;
    const values = (result.values ?? [])
      .map((v) => v.value)
      .filter((v) => v !== null && v !== undefined && v !== "")
      .map(String);
    if (!values.length) continue;
    const value = values.length > 1 ? values : values[0];
    answers[linkId] = value;
    // A registered group's children are "<group>__<field>"; read them by field too.
    const field = linkId.includes("__")
      ? linkId.split("__").slice(1).join("__")
      : undefined;
    if (field && !(field in answers)) answers[field] = value;
  }
  return {
    id: raw.id,
    slug: raw.questionnaire?.slug ?? slug,
    title: raw.questionnaire?.title ?? slug,
    time: Date.parse(raw.created_date),
    encounter: raw.encounter,
    answers,
  };
}

const PAGE_SIZE = 100;

/** The patient's completed responses to some MCH forms, oldest first. */
export async function loadEntries(
  patientId: string,
  slugs: string[],
  signal?: AbortSignal,
): Promise<FormEntry[]> {
  const pages = await Promise.all(
    slugs.map(async (slug) => {
      const page = await request<{ results: RawResponse[] }>(
        "GET",
        `/api/v1/patient/${id(patientId)}/questionnaire_response/`,
        {
          params: {
            questionnaire_slug: slug,
            limit: String(PAGE_SIZE),
            ordering: "-created_date",
          },
          signal,
        },
      );
      return page.results
        .filter((r) => r.status === "completed")
        .map((r) => toEntry(r, slug));
    }),
  );
  return pages.flat().sort((a, b) => a.time - b.time);
}

// ---- Records ----------------------------------------------------------------

export interface PatientRecord extends Patient {
  name: string;
  phone_number?: string;
  address?: string | null;
  permanent_address?: string | null;
  pincode?: number | null;
  geo_organization?: { id: string } | null;
  year_of_birth?: number | null;
}

export interface Tag {
  id: string;
  display: string;
  description?: string | null;
  category?: string;
  priority?: number;
  metadata?: { color?: string | null } | null;
}

export const loadPatientRecord = (
  patientId: string,
  signal?: AbortSignal,
  facilityId?: string,
) =>
  request<PatientRecord & { facility_tags?: Tag[]; instance_tags?: Tag[] }>(
    "GET",
    `/api/v1/patient/${id(patientId)}/`,
    { signal, params: { facility: facilityId } },
  );

export interface EncounterRecord {
  id: string;
  status: string;
  encounter_class: string;
  facility: { id: string };
  organizations?: { id: string }[];
}

export const loadEncounter = (encounterId: string, signal?: AbortSignal) =>
  request<EncounterRecord>("GET", `/api/v1/encounter/${id(encounterId)}/`, {
    signal,
  });

export interface Observation {
  id: string;
  effective_datetime: string;
  main_code?: { code: string } | null;
  value?: { value?: string | number | null } | null;
}

/** The latest final reading of each LOINC code. */
export async function latestReadings(
  patientId: string,
  codes: string[],
  signal?: AbortSignal,
): Promise<Record<string, { value: number; time: number }>> {
  const page = await request<{ results: Observation[] }>(
    "GET",
    `/api/v1/patient/${id(patientId)}/observation/`,
    {
      params: {
        codes: codes.join(","),
        status: "final,amended",
        limit: "100",
        ordering: "-effective_datetime",
      },
      signal,
    },
  );
  const out: Record<string, { value: number; time: number }> = {};
  for (const o of page.results) {
    const code = o.main_code?.code;
    const value = Number(o.value?.value);
    const time = Date.parse(o.effective_datetime);
    if (!code || !Number.isFinite(value)) continue;
    if (!out[code] || out[code].time < time) out[code] = { value, time };
  }
  return out;
}

// ---- Forms ------------------------------------------------------------------

interface QuestionnaireDef {
  id: string;
  slug: string;
  questions: RawQuestion[];
}

const forms = new Map<string, Promise<QuestionnaireDef>>();

/** A form by slug (cached for the page's life). */
export function loadForm(slug: string): Promise<QuestionnaireDef> {
  if (!forms.has(slug)) {
    forms.set(
      slug,
      request<{ results: QuestionnaireDef[] }>(
        "GET",
        "/api/v1/questionnaire/",
        {
          params: { slug, limit: "1" },
        },
      ).then((page) => {
        if (!page.results[0])
          throw new Error(`The form "${slug}" is not installed`);
        return page.results[0];
      }),
    );
  }
  const form = forms.get(slug)!;
  form.catch(() => forms.delete(slug));
  return form;
}

/** Submit a form through CARE's questionnaire API, answers keyed by link_id. */
export async function submitForm(
  slug: string,
  patientId: string,
  answers: Record<string, string | number | boolean>,
  encounterId?: string,
) {
  const form = await loadForm(slug);
  const ids = new Map<string, string>();
  for (const [qid, linkId] of linkIds(form.questions)) ids.set(linkId, qid);
  const results = Object.entries(answers).map(([linkId, value]) => {
    const questionId = ids.get(linkId);
    if (!questionId) throw new Error(`"${slug}" has no question "${linkId}"`);
    return { question_id: questionId, values: [{ value: String(value) }] };
  });
  return request<{ id: string }>(
    "POST",
    `/api/v1/questionnaire/${id(form.id)}/submit/`,
    {
      body: {
        resource_id: patientId,
        patient: patientId,
        ...(encounterId ? { encounter: encounterId } : {}),
        results,
      },
    },
  );
}

// ---- Mother and baby link ---------------------------------------------------

/** One side of a mother-baby link, as the family-link form records it. */
export interface Link {
  /** What the patient whose record holds the form is. */
  relation: "Mother" | "Child";
  patientId: string;
  patientName: string;
  time: number;
}

export const FAMILY_FORM = "mch-family-link";

/** The patient's current links: the latest family-link form per linked record. */
export function linksOf(entries: FormEntry[]): Link[] {
  const latest = new Map<string, { link: Link; active: boolean }>();
  for (const e of entries.filter((x) => x.slug === FAMILY_FORM)) {
    const a = e.answers;
    const patientId = String(a.patient_id ?? "");
    if (!patientId) continue;
    latest.set(patientId, {
      active: a.active !== "false",
      link: {
        relation: a.relation === "Child" ? "Child" : "Mother",
        patientId,
        patientName: String(a.patient_name ?? ""),
        time: e.time,
      },
    });
  }
  return [...latest.values()].filter((l) => l.active).map((l) => l.link);
}

/** Record a link on both records, so each side's card shows the other. */
export async function linkMotherAndChild(
  mother: { id: string; name: string },
  child: { id: string; name: string },
  active = true,
) {
  await submitForm(FAMILY_FORM, mother.id, {
    family__relation: "Mother",
    family__patient_id: child.id,
    family__patient_name: child.name,
    family__active: active,
  });
  await submitForm(FAMILY_FORM, child.id, {
    family__relation: "Child",
    family__patient_id: mother.id,
    family__patient_name: mother.name,
    family__active: active,
  });
}

/**
 * Register a baby from the mother's encounter, with core APIs only: a patient
 * with the mother's contact details, an open encounter in the same facility
 * and teams, and the link on both records.
 */
export async function registerNewborn(input: {
  motherId: string;
  motherEncounterId: string;
  name?: string;
  gender: string;
  dateOfBirth: string;
}) {
  const [mother, encounter] = await Promise.all([
    loadPatientRecord(input.motherId),
    loadEncounter(input.motherEncounterId),
  ]);
  const name = input.name?.trim() || `Baby of ${mother.name}`;
  const baby = await request<{ id: string }>("POST", "/api/v1/patient/", {
    body: {
      name,
      gender: input.gender,
      date_of_birth: input.dateOfBirth,
      phone_number: mother.phone_number,
      geo_organization: mother.geo_organization?.id,
      address: mother.address,
      permanent_address: mother.permanent_address,
      pincode: mother.pincode,
    },
  });
  await request("POST", "/api/v1/encounter/", {
    body: {
      patient: baby.id,
      facility: encounter.facility.id,
      organizations: (encounter.organizations ?? []).map((o) => o.id),
      status: "in_progress",
      encounter_class: encounter.encounter_class,
      priority: "routine",
      period: { start: new Date().toISOString() },
    },
  });
  await linkMotherAndChild(
    { id: mother.id, name: mother.name },
    { id: baby.id, name },
  );
  return { id: baby.id, name };
}

export interface PatientMatch {
  id: string;
  name: string;
  gender?: string;
  partial_id?: string;
}

/** CARE's phone search; it returns partial records. */
export const searchByPhone = (phone: string) =>
  request<{ results: PatientMatch[] }>("POST", "/api/v1/patient/search/", {
    body: { phone_number: phone },
  });
