import assert from "node:assert/strict";
import { test } from "node:test";

import { alertsFor, currentLabour, type LcgPoint } from "./lcg";

const H = 3_600_000;
const p = (hours: number, more: Partial<LcgPoint>): LcgPoint => ({
  time: hours * H,
  ...more,
});

test("normal values raise no alert", () => {
  assert.deepEqual(
    alertsFor(
      p(0, {
        fhr: 140,
        contractions: 4,
        pulse: 88,
        sbp: 118,
        dbp: 76,
        temperature: 36.9,
        cervix: 6,
      }),
      [],
    ),
    [],
  );
});

test("fetal heart, late decelerations, BP and fever alert", () => {
  const fields = alertsFor(
    p(0, {
      fhr: 168,
      deceleration: "Late",
      sbp: 146,
      dbp: 94,
      temperature: 37.6,
    }),
    [],
  ).map((a) => a.field);
  assert.deepEqual(fields, ["fhr", "deceleration", "sbp", "temperature"]);
});

test("too long at one dilatation alerts at the WHO limit", () => {
  const before = [p(0, { cervix: 7 }), p(2, { cervix: 7 })];
  assert.equal(alertsFor(p(2.5, { cervix: 7 }), before).length, 0);
  assert.equal(alertsFor(p(3, { cervix: 7 }), before)[0].field, "cervix");
});

test("the current labour starts after a gap of more than a day", () => {
  const points = [p(0, {}), p(1, {}), p(200, {}), p(201, {})];
  assert.equal(currentLabour(points).length, 2);
});
