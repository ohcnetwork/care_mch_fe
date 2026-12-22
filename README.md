# CARE Mother and Child Health (MCH)

A CARE app for the whole mother-and-child continuum: pregnancy, labour and
birth, the postnatal weeks, the newborn and the child to five years. It is
frontend-only and models everything with CARE's own FHIR resources, so there
is no backend plugin and no database migration:

| Need                                                         | How it is modelled in CARE                                                                                                                   |
| ------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------- |
| Clinical readings (BP, Hb, fetal heart, weight, MUAC, EPDS…) | Questionnaire answers with LOINC codes, saved as **Observations**                                                                            |
| Pregnancy facts (LMP, EDD, gravida, parity)                  | Observations (8665-2, 11778-8, 11996-6, 11977-6)                                                                                             |
| Risk (pre-eclampsia, anaemia, PPH, PSBI, SAM…)               | **Questionnaire actions**: on submit, a rule over the answers tags the patient, raises the encounter priority and shows the Indian next step |
| Partograph entry                                             | A **registered question group**: the plugin draws the partograph entry form; the fields stay ordinary questions and observations             |
| Mother–baby link                                             | A registered question group on a patient form, filled on both records                                                                        |
| Screens                                                      | Five **workspaces** built from core widgets plus this plugin's widgets                                                                       |

Built for Indian practice (MoHFW, FOGSI, IAP): four ANC visits plus the PMSMA
check on the 9th, PMSMA high-risk factors, Anaemia Mukt Bharat grades, DIPSI
for GDM (MoHFW 2018), FOGSI low-dose aspirin, the partograph for every birth
(LaQshya) with FHR 120 to 160, MoHFW PPH first response with tranexamic acid,
HBNC postnatal visits (days 1, 3, 7, 14, 21, 28, 42), MoHFW PSBI management and
SNCU referral, KMC, Tele MANAS for EPDS, the RBSK developmental screen with DEIC
referral, and CMAM 2023 for wasting. Growth uses WHO standards, as IAP advises.

## What's in it

**Workspace widgets** (encounter and patient history pages):

| Widget             | Type                             | Shows                                                                                                           |
| ------------------ | -------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| Pregnancy timeline | `care_mch_fe.pregnancy_timeline` | Gestation, EDD, the 4 MoHFW ANC visits and PMSMA checks, then the HBNC postnatal visits after a birth record    |
| Partograph         | `care_mch_fe.labour_care_guide`  | The current labour as a grid, abnormal values in red, and a cervicograph with the alert and action lines        |
| Mother and baby    | `care_mch_fe.mother_baby`        | The linked mother or baby with their latest readings and the birth details; register a newborn or link a record |
| Risk flags         | `care_mch_fe.risk_tags`          | The patient's clinical tags, which the forms' actions keep up to date                                           |

**Question groups** (add them to a form in the questionnaire studio):

- `care_mch_fe.labour_care_guide`: one Labour Care Guide time point, grouped
  as on the WHO form, with live alerts.
- `care_mch_fe.family_link`: links a patient to their mother or baby, picked
  by phone number.

**Setup files** in [`setup/`](setup):

- `mch_forms.py`: the 25 MCH forms, their 27 risk actions and the 13 risk tags.
- `build_workspaces.py` → `workspaces.json`: the five workspaces (antenatal
  care, labour and birth, postnatal mother, newborn and KMC, well child 0–5).
- `install.py`: installs tags, forms and workspaces in a facility over the REST API.
- `demo_seed.py`: five fictional families for a demo.

## Install

### 1. The frontend

Build the plugin (`npm ci && npm run build`) and host `dist/`. Then either add
a plug config (`POST /api/v1/plug_config/`, or `/admin/apps`):

```json
{
  "slug": "care_mch_fe",
  "meta": {
    "name": "Mother and child health",
    "url": "https://<host>/assets/remoteEntry.js"
  }
}
```

or build CARE with
`REACT_ENABLED_APPS=ohcnetwork/care_mch_fe@<host>/assets/remoteEntry.js`.

The workspaces also use the growth chart widget from
[care_growth_fe](https://github.com/ohcnetwork/care_growth_fe); enable it too.

### 2. Forms, tags and workspaces

```sh
CARE_PASSWORD=... python3 setup/install.py \
  --api https://care-api.example.org --username admin --facility <facility id>
```

It is safe to run again; it updates what it finds by tag name, form slug and
workspace name. By default every role can use the forms and every department
of the facility can use the workspaces; narrow that with `--roles` and
`--teams`. Pick a workspace from the workspace menu on an encounter.

### 3. A demo (optional)

`demo_seed.py` loads five fictional families into a facility: a woman at 34
weeks with rising BP, a labour with a fetal heart alert, a past birth with a
PPH caught early and a thriving baby, a 34-week baby on KMC, and a 10-month-old
with moderate wasting. Every form goes through CARE's submit API as the demo
clinicians, so the risk actions run as they would on the ward. Run it in
CARE's Django shell, which it needs only to date each form back to the day it
belongs to:

```sh
MCH_SETUP_DIR=/path/to/care_mch_fe/setup MCH_FACILITY="<facility id or name>" \
  python manage.py shell -c "exec(open('/path/to/care_mch_fe/setup/demo_seed.py').read())"
```

`MCH_RESET=1` removes the demo patients first; `MCH_REMOVE=1` only removes
them. It refuses to run with `DEBUG` off unless `MCH_ALLOW_PRODUCTION=1`.

## Notes on the risk rules

- A rule reads answers as `q_<link_id>`. Every answer a rule reads is a
  required question, because CARE fails the whole submission when a rule
  names a question that was left blank. A small core change (unanswered
  questions read as `None`, and list literals allowed) would let rules use
  optional questions too.
- Numbers reach a rule as plain numbers (CARE's form sends no unit; the
  observation takes the question's unit).
- Tags stay until someone removes them. Remove pregnancy tags after the birth.

## Known gaps

- Growth charts use the WHO standards, which flag preterm babies as very
  small; INTERGROWTH-21st charts for preterm babies, and weight-for-length,
  belong in care_growth_fe.
- CARE has no `Patient.link` or `RelatedPerson`. The mother–baby link here is
  a pair of form answers; a core link would give it integrity and access rules.
- A facility dashboard of MCH indicators (ANC4/ANC8, PPH, PNC within 48 h,
  SAM/MAM) needs a facility-wide way to count form answers, which CARE's API
  does not offer yet.

## Develop

```sh
npm ci
npm run build && npm run preview   # serves dist/ on :4193
npm test                           # unit tests for the timeline, LCG and link logic
npm run lint && npm run typecheck
python3 setup/export_group_schemas.py   # after changing a group's questions in mch_forms.py
python3 setup/build_workspaces.py setup/workspaces.json
```

Point a local CARE at it with
`REACT_ENABLED_APPS=ohcnetwork/care_mch_fe@localhost:4193/assets/remoteEntry.js`.
`setup/validate_workspaces.ts` checks the workspaces against care_fe's schemas;
run it from a care_fe checkout with `npx tsx`.

## License

MIT
