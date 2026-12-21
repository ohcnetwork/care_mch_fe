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

test("34 weeks with 5 contacts: done, missed, due and upcoming slots", () => {
  const lmp = now - 34 * WEEK;
  const contacts = [12, 20, 26, 30].map((ga) =>
    entry("mch-anc-contact", lmp + ga * WEEK, { ga_weeks: String(ga) }),
  );
  const view = pregnancyView(
    [
      entry("mch-anc-registration", lmp + 12 * WEEK, { lmp: iso(lmp) }),
      ...contacts,
    ],
    now,
  );
  assert.equal(view.stage, "pregnant");
  assert.equal(view.gaWeeks, 34);
  assert.equal(view.trimester, 3);
  assert.equal(view.contacts, 4);
  assert.deepEqual(
    view.anc.map((s) => s.state),
    ["done", "done", "done", "done", "due", "upcoming", "upcoming", "upcoming"],
  );
});

test("a skipped window is missed", () => {
  const lmp = now - 28 * WEEK;
  const view = pregnancyView(
    [
      entry("mch-anc-registration", lmp + 10 * WEEK, { lmp: iso(lmp) }),
      entry("mch-anc-contact", lmp + 10 * WEEK, { ga_weeks: "10" }),
    ],
    now,
  );
  assert.deepEqual(
    view.anc.slice(0, 4).map((s) => s.state),
    ["done", "missed", "missed", "due"],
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
        pnc_contact: "Within 24 hours",
      }),
      entry("mch-pnc-mother", born + 60 * 3_600_000, {
        pnc_contact: "48 to 72 hours",
      }),
    ],
    now,
  );
  assert.equal(view.stage, "postnatal");
  assert.equal(view.daysSinceBirth, 4);
  assert.equal(view.birth?.weight, 1.85);
  assert.deepEqual(
    view.pnc.map((s) => s.state),
    ["done", "done", "upcoming", "upcoming"],
  );
  // Born at 34 weeks: the 36, 38 and 40 week contacts drop off; 34 was missed.
  assert.deepEqual(
    view.anc.map((s) => s.at),
    [12, 20, 26, 30, 34],
  );
  assert.equal(view.anc[4].state, "missed");
});
