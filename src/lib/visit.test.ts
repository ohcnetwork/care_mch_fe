import assert from "node:assert/strict";
import { test } from "node:test";

import type { FormEntry } from "./api";
import { DAY, WEEK } from "./answers";
import { nextPmsmaDay, visitPlan } from "./visit";

const now = Date.parse("2026-12-22T10:00:00");
const iso = (t: number) => new Date(t).toISOString().slice(0, 10);
const entry = (
  slug: string,
  time: number,
  encounter: string,
  answers: FormEntry["answers"] = {},
): FormEntry => ({
  id: `${slug}-${time}`,
  slug,
  title: slug,
  time,
  encounter,
  answers,
});

test("ANC at 25 weeks: done here, recorded once, and DIPSI due at 24 to 28", () => {
  const lmp = now - 25 * WEEK;
  const entries = [
    entry("mch-anc-registration", lmp + 10 * WEEK, "e1", { lmp: iso(lmp) }),
    entry("mch-gdm-dipsi", lmp + 10 * WEEK, "e1"),
    entry("mch-anc-hrp-screen", lmp + 10 * WEEK, "e1"),
    entry("mch-anc-contact", now - 600_000, "today"),
  ];
  const plan = visitPlan("anc", entries, "today", undefined, now);
  const state = Object.fromEntries(plan.steps.map((s) => [s.slug, s.state]));
  assert.equal(state["mch-anc-contact"], "done");
  assert.equal(state["mch-anc-hrp-screen"], "recorded");
  assert.equal(state["mch-anc-labs"], "todo");
  assert.equal(
    plan.steps.find((s) => s.slug === "mch-gdm-dipsi")?.due,
    "due_dipsi_24",
  );
  assert.equal(plan.done, 1);
  assert.equal(plan.next?.key, "next_pmsma");
});

test("well child at 7 months: next HBYC visit at 9 months", () => {
  const plan = visitPlan("well_child", [], "today", now - 210 * DAY, now);
  assert.equal(plan.next?.key, "next_hbyc");
  assert.equal(plan.next?.values.month, 9);
});

test("the PMSMA day is the 9th, this month or next", () => {
  assert.equal(
    new Date(nextPmsmaDay(Date.parse("2026-12-05T10:00"))).getDate(),
    9,
  );
  assert.equal(
    new Date(nextPmsmaDay(Date.parse("2026-12-22T10:00"))).getMonth(),
    0,
  );
});
