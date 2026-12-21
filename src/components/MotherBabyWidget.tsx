import { useState } from "react";

import { Frame, Loaded } from "@/components/Frame";
import { Fact } from "@/components/Fact";
import { useLoad } from "@/hooks/useLoad";
import { useTranslation } from "@/hooks/useTranslation";
import {
  ApiError,
  FAMILY_FORM,
  latestReadings,
  linkMotherAndChild,
  linksOf,
  loadEntries,
  loadPatientRecord,
  registerNewborn,
  searchByPhone,
  type FormEntry,
  type Link,
  type PatientMatch,
  type PatientRecord,
} from "@/lib/api";
import { first, num, time } from "@/lib/answers";
import { formatAge, formatDate } from "@/lib/format";
import type { PluginPatientWidgetProps } from "@/types/host";

const MOTHER_CODES: [string, string][] = [
  ["8480-6", "sbp"],
  ["8462-4", "dbp"],
  ["718-7", "hb"],
];
const CHILD_CODES: [string, string][] = [
  ["29463-7", "weight"],
  ["56072-2", "muac"],
];

interface Person {
  link: Link;
  record?: PatientRecord;
  restricted: boolean;
  readings: Record<string, number>;
}

async function loadPerson(link: Link, signal: AbortSignal): Promise<Person> {
  try {
    const record = await loadPatientRecord(link.patientId, signal);
    const codes = link.relation === "Child" ? MOTHER_CODES : CHILD_CODES;
    const found = await latestReadings(
      link.patientId,
      codes.map(([c]) => c),
      signal,
    ).catch(() => ({}));
    const readings: Record<string, number> = {};
    for (const [code, key] of codes) {
      const r = (found as Record<string, { value: number }>)[code];
      if (r) readings[key] = r.value;
    }
    return { link, record, restricted: false, readings };
  } catch (error) {
    if (
      error instanceof ApiError &&
      (error.status === 403 || error.status === 404)
    )
      return { link, restricted: true, readings: {} };
    throw error;
  }
}

/** The mother's birth record for a baby born on `dob`. */
function birthOf(entries: FormEntry[], dob: string | null | undefined) {
  const record = entries
    .filter((e) => e.slug === "mch-birth-record")
    .find((e) => {
      const born = time(e.answers.birth_datetime);
      return (
        born !== undefined &&
        dob &&
        new Date(born).toLocaleDateString("en-CA") === dob
      );
    });
  if (!record) return undefined;
  const a = record.answers;
  return {
    mode: first(a.mode),
    weight: num(a.birth_weight),
    ga: num(a.ga_at_birth),
    bloodLoss: num(a.blood_loss_ml),
    apgar: num(a.apgar_5),
  };
}

async function loadFamily(patientId: string, signal: AbortSignal) {
  const [patient, entries] = await Promise.all([
    loadPatientRecord(patientId, signal),
    loadEntries(patientId, [FAMILY_FORM, "mch-birth-record"], signal),
  ]);
  const people = await Promise.all(
    linksOf(entries).map((l) => loadPerson(l, signal)),
  );
  // A baby's birth details are on the mother's record.
  const mother = people.find(
    (p) => p.link.relation === "Child" && !p.restricted,
  );
  const motherBirths = mother
    ? await loadEntries(
        mother.link.patientId,
        ["mch-birth-record"],
        signal,
      ).catch(() => [])
    : [];
  return { patient, entries, people, motherBirths };
}

/** Old enough to be a mother: 10 years or more (or unknown). */
function isAdult(dob: string | null | undefined, year?: number | null) {
  const born = dob
    ? Date.parse(`${dob}T00:00:00`)
    : year
      ? Date.UTC(year, 0, 1)
      : undefined;
  return born === undefined || Date.now() - born > 10 * 365.25 * 86_400_000;
}

/** The mother and baby records side by side, linked with core forms. */
export default function MotherBabyWidget({
  patientId,
  encounterId,
  readOnly,
  facilityId,
  title,
}: PluginPatientWidgetProps) {
  const { t } = useTranslation();
  const [load, reload] = useLoad(
    (signal) => loadFamily(patientId, signal),
    [patientId],
  );
  const [mode, setMode] = useState<"none" | "register" | "link">("none");

  return (
    <Frame
      title={title || t("family_title")}
      actions={
        !readOnly && load.state === "ready" && mode === "none" ? (
          <>
            {encounterId &&
              load.data.patient.gender === "female" &&
              isAdult(
                load.data.patient.date_of_birth,
                load.data.patient.year_of_birth,
              ) && (
                <button
                  type="button"
                  className="cm-button"
                  onClick={() => setMode("register")}
                >
                  {t("register_newborn")}
                </button>
              )}
            <button
              type="button"
              className="cm-button cm-button-ghost"
              onClick={() => setMode("link")}
            >
              {t("link_record")}
            </button>
          </>
        ) : undefined
      }
    >
      <Loaded load={load}>
        {({ patient, entries, people, motherBirths }) => (
          <div className="cm-stack">
            {mode === "register" && encounterId && (
              <RegisterNewborn
                motherId={patientId}
                encounterId={encounterId}
                onDone={() => {
                  setMode("none");
                  reload();
                }}
              />
            )}
            {mode === "link" && (
              <LinkExisting
                patient={patient}
                onDone={() => {
                  setMode("none");
                  reload();
                }}
              />
            )}
            {people.length === 0 && mode === "none" && (
              <p className="cm-muted">{t("family_none")}</p>
            )}
            <ul className="cm-people">
              {people.map((p) => {
                const isBaby = p.link.relation === "Mother";
                const birth = isBaby
                  ? birthOf(entries, p.record?.date_of_birth)
                  : birthOf(motherBirths, patient.date_of_birth);
                const href = facilityId
                  ? `/facility/${facilityId}/patient/${p.link.patientId}`
                  : undefined;
                return (
                  <li key={p.link.patientId} className="cm-person">
                    <div className="cm-person-head">
                      <span
                        className={`cm-role cm-role-${isBaby ? "baby" : "mother"}`}
                      >
                        {isBaby ? t("role_baby") : t("role_mother")}
                      </span>
                      {href ? (
                        <a href={href} className="cm-strong">
                          {p.record?.name ?? p.link.patientName}
                        </a>
                      ) : (
                        <span className="cm-strong">
                          {p.record?.name ?? p.link.patientName}
                        </span>
                      )}
                      {p.record && (
                        <span className="cm-muted">
                          {formatAge(p.record.date_of_birth)}
                        </span>
                      )}
                    </div>
                    {p.restricted ? (
                      <p className="cm-hint">{t("restricted")}</p>
                    ) : (
                      <div className="cm-facts">
                        {isBaby ? (
                          <>
                            {p.readings.weight !== undefined && (
                              <Fact
                                label={t("weight")}
                                value={`${p.readings.weight} kg`}
                              />
                            )}
                            {p.readings.muac !== undefined && (
                              <Fact
                                label={t("muac")}
                                value={`${p.readings.muac} cm`}
                              />
                            )}
                          </>
                        ) : (
                          <>
                            {p.readings.sbp !== undefined && (
                              <Fact
                                label={t("bp")}
                                value={`${p.readings.sbp}/${p.readings.dbp ?? "?"}`}
                              />
                            )}
                            {p.readings.hb !== undefined && (
                              <Fact
                                label={t("hb")}
                                value={`${p.readings.hb} g/dL`}
                              />
                            )}
                          </>
                        )}
                        {birth && (
                          <>
                            <Fact
                              label={t("birth")}
                              value={[birth.mode, birth.ga && `${birth.ga} wk`]
                                .filter(Boolean)
                                .join(", ")}
                            />
                            {birth.weight !== undefined && (
                              <Fact
                                label={t("birth_weight")}
                                value={`${birth.weight} kg`}
                              />
                            )}
                            {birth.bloodLoss !== undefined && (
                              <Fact
                                label={t("blood_loss")}
                                value={`${birth.bloodLoss} ml`}
                              />
                            )}
                          </>
                        )}
                      </div>
                    )}
                    <p className="cm-hint">
                      {t("linked_on", { date: formatDate(p.link.time) })}
                    </p>
                  </li>
                );
              })}
            </ul>
          </div>
        )}
      </Loaded>
    </Frame>
  );
}

function RegisterNewborn({
  motherId,
  encounterId,
  onDone,
}: {
  motherId: string;
  encounterId: string;
  onDone: () => void;
}) {
  const { t } = useTranslation();
  const [name, setName] = useState("");
  const [gender, setGender] = useState("female");
  const [dob, setDob] = useState(new Date().toLocaleDateString("en-CA"));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(undefined);
    try {
      await registerNewborn({
        motherId,
        motherEncounterId: encounterId,
        name,
        gender,
        dateOfBirth: dob,
      });
      onDone();
    } catch (err) {
      setError(
        err instanceof ApiError
          ? JSON.stringify(err.body ?? err.status)
          : String(err),
      );
      setBusy(false);
    }
  };
  return (
    <form className="cm-form" onSubmit={submit}>
      <label>
        {t("baby_name")}
        <input
          value={name}
          placeholder={t("baby_name_hint")}
          onChange={(e) => setName(e.target.value)}
        />
      </label>
      <label>
        {t("sex")}
        <select value={gender} onChange={(e) => setGender(e.target.value)}>
          <option value="female">{t("female")}</option>
          <option value="male">{t("male")}</option>
        </select>
      </label>
      <label>
        {t("date_of_birth")}
        <input
          type="date"
          value={dob}
          required
          onChange={(e) => setDob(e.target.value)}
        />
      </label>
      <p className="cm-hint">{t("register_hint")}</p>
      {error && (
        <p className="cm-error" role="alert">
          {error}
        </p>
      )}
      <div className="cm-actions">
        <button type="submit" className="cm-button" disabled={busy}>
          {busy ? t("saving") : t("register")}
        </button>
        <button
          type="button"
          className="cm-button cm-button-ghost"
          onClick={onDone}
        >
          {t("cancel")}
        </button>
      </div>
    </form>
  );
}

function LinkExisting({
  patient,
  onDone,
}: {
  patient: PatientRecord;
  onDone: () => void;
}) {
  const { t } = useTranslation();
  const [phone, setPhone] = useState(patient.phone_number ?? "+91");
  const [matches, setMatches] = useState<PatientMatch[]>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const search = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(undefined);
    try {
      const found = await searchByPhone(phone);
      setMatches(found.results.filter((m) => m.id !== patient.id));
    } catch (err) {
      setError(String(err));
    }
  };
  const link = async (m: PatientMatch, patientIs: "Mother" | "Child") => {
    setBusy(true);
    setError(undefined);
    const self = { id: patient.id, name: patient.name };
    const other = { id: m.id, name: m.name };
    try {
      await (patientIs === "Mother"
        ? linkMotherAndChild(self, other)
        : linkMotherAndChild(other, self));
      onDone();
    } catch (err) {
      setError(
        err instanceof ApiError && err.status === 403
          ? t("error_forbidden_link")
          : String(err),
      );
      setBusy(false);
    }
  };
  return (
    <div className="cm-form">
      <form onSubmit={search} className="cm-row">
        <label>
          {t("phone")}
          <input value={phone} onChange={(e) => setPhone(e.target.value)} />
        </label>
        <button type="submit" className="cm-button">
          {t("search")}
        </button>
        <button
          type="button"
          className="cm-button cm-button-ghost"
          onClick={onDone}
        >
          {t("cancel")}
        </button>
      </form>
      {matches?.length === 0 && <p className="cm-muted">{t("no_matches")}</p>}
      <ul className="cm-matches">
        {matches?.map((m) => (
          <li key={m.id}>
            <span>{m.name}</span>
            {patient.gender === "female" && (
              <button
                type="button"
                className="cm-button cm-button-ghost"
                disabled={busy}
                onClick={() => link(m, "Mother")}
              >
                {t("link_as_child")}
              </button>
            )}
            {m.gender === "female" && (
              <button
                type="button"
                className="cm-button cm-button-ghost"
                disabled={busy}
                onClick={() => link(m, "Child")}
              >
                {t("link_as_mother")}
              </button>
            )}
          </li>
        ))}
      </ul>
      {error && (
        <p className="cm-error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
