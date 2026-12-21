import assert from "node:assert/strict";
import { test } from "node:test";

import { linksOf, toEntry, type FormEntry } from "./api";

test("toEntry keys answers by link id, and group children by field too", () => {
  const entry = toEntry(
    {
      id: "r1",
      status: "completed",
      created_date: "2026-12-21T04:30:00Z",
      questionnaire: {
        slug: "mch-labour-care-guide",
        questions: [
          {
            id: "g",
            link_id: "lcg",
            questions: [
              { id: "q1", link_id: "lcg__fhr" },
              { id: "q2", link_id: "lcg__pain" },
            ],
          },
        ],
      },
      responses: [
        { question_id: "q1", values: [{ value: 168 }] },
        {
          question_id: "q2",
          values: [{ value: "Massage" }, { value: "Breathing" }],
        },
      ],
    },
    "x",
  );
  assert.equal(entry.answers.lcg__fhr, "168");
  assert.equal(entry.answers.fhr, "168");
  assert.deepEqual(entry.answers.pain, ["Massage", "Breathing"]);
  assert.equal(entry.time, Date.parse("2026-12-21T04:30:00Z"));
});

test("linksOf keeps the latest form per linked record and drops ended links", () => {
  const e = (time: number, answers: FormEntry["answers"]): FormEntry => ({
    id: String(time),
    slug: "mch-family-link",
    title: "",
    time,
    answers,
  });
  const links = linksOf([
    e(1, {
      relation: "Mother",
      patient_id: "baby",
      patient_name: "Ananya",
      active: "true",
    }),
    e(2, {
      relation: "Mother",
      patient_id: "other",
      patient_name: "Wrong",
      active: "true",
    }),
    e(3, {
      relation: "Mother",
      patient_id: "other",
      patient_name: "Wrong",
      active: "false",
    }),
  ]);
  assert.deepEqual(
    links.map((l) => l.patientId),
    ["baby"],
  );
  assert.equal(links[0].relation, "Mother");
});
