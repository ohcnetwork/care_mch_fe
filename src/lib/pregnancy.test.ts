import assert from "node:assert/strict";
import { test } from "node:test";

import type { FormEntry } from "./api";
import { DAY, WEEK } from "./answers";
import { pregnancyView } from "./pregnancy";

const now = Date.parse("2026-12-21T10:00:00");
const iso = (t: number) => new Date(t).toISOString().slice(0, 10);
const entry = (
  slug: string,
  time: number,
  answers: FormEntry["answers"],
): FormEntry => ({
  id: `${slug}-${time}`,
  slug,
  title: slug,
  time,
  answers,
});

test("no registration means no pregnancy", () => {
  assert.equal(pregnancyView([], now).stage, "none");
});

test("30 weeks with 3 visits: done, due and upcoming slots", () => {
  const lmp = now - 30 * WEEK;
  const contacts = [11, 20, 24].map((ga) =>
    entry("mch-anc-contact", lmp + ga * WEEK, {
      ga_weeks: String(ga),
      pmsma: ga === 24 ? "true" : "false",
    }),
  );
  const view = pregnancyView(
    [
      entry("mch-anc-registration", lmp + 12 * WEEK, { lmp: iso(lmp) }),
      ...contacts,
    ],
    now,
  );
  assert.equal(view.stage, "pregnant");
  assert.equal(view.gaWeeks, 30);
  assert.equal(view.trimester, 3);
  assert.equal(view.contacts, 3);
  assert.equal(view.pmsma, 1);
  assert.deepEqual(
    view.anc.map((s) => s.state),
    ["done", "done", "due", "upcoming"],
  );
});

test("a skipped window is missed", () => {
  const lmp = now - 30 * WEEK;
  const view = pregnancyView(
    [
      entry("mch-anc-registration", lmp + 10 * WEEK, { lmp: iso(lmp) }),
      entry("mch-anc-contact", lmp + 10 * WEEK, { ga_weeks: "10" }),
    ],
    now,
  );
  assert.deepEqual(
    view.anc.map((s) => s.state),
    ["done", "missed", "due", "upcoming"],
  );
});

test("after a birth record the PNC schedule applies", () => {
  const born = now - 4 * DAY;
  const lmp = born - 34 * WEEK;
  const view = pregnancyView(
    [
      entry("mch-anc-registration", lmp + 11 * WEEK, {
        edd: iso(lmp + 280 * DAY),
      }),
      entry("mch-birth-record", born, {
        birth_datetime: new Date(born).toISOString(),
        birth_weight: "1.85",
        ga_at_birth: "34",
      }),
      entry("mch-pnc-mother", born + 18 * 3_600_000, {
        pnc_contact: "Day 1 (within 24 hours)",
      }),
      entry("mch-pnc-mother", born + 60 * 3_600_000, {
        pnc_contact: "Day 3",
      }),
    ],
    now,
  );
  assert.equal(view.stage, "postnatal");
  assert.equal(view.daysSinceBirth, 4);
  assert.equal(view.birth?.weight, 1.85);
  assert.deepEqual(
    view.pnc.map((s) => s.state),
    [
      "done",
      "done",
      "upcoming",
      "upcoming",
      "upcoming",
      "upcoming",
      "upcoming",
    ],
  );
  // Born at 34 weeks: the 36-week visit drops off; the 28 to 34 one was missed.
  assert.deepEqual(
    view.anc.map((s) => s.at),
    [12, 26, 34],
  );
  assert.equal(view.anc[2].state, "missed");
});
