"""Builds CARE workspace templates for a full mother-and-child continuum of care.

Each workspace is a CARE workspace record (name, description, status, template).
The template is what goes into the workspace studio's JSON field.
Every reading is LOINC coded, as the forms in mch_forms.py record it.
"""

import json
import sys

LOINC = "http://loinc.org"


def code(c, display, system=LOINC):
    return {"system": system, "code": c, "display": display}


def rng(display, lo=None, hi=None, highlight=False):
    r = {"interpretation": {"display": display}}
    if highlight:
        r["interpretation"]["highlight"] = True
    if lo is not None:
        r["min"] = lo
    if hi is not None:
        r["max"] = hi
    return r


def age(lo, hi, unit):
    return {
        "metric": "patient_age",
        "operation": "in_range",
        "value": {"min": lo, "max": hi, "value_type": unit},
    }


def row(label, codes, unit=None, precision=None, ranges=None):
    r = {"label": label, "codes": codes}
    if unit:
        r["unit"] = unit
    if precision is not None:
        r["precision"] = precision
    if ranges:
        r["qualified_ranges"] = ranges
    return r


def w(type_, title=None, config=None, visible_when=None):
    d = {"type": type_}
    if title:
        d["title"] = title
    if config:
        d["config"] = config
    if visible_when:
        d["visible_when"] = {"encounter.status": visible_when}
    return d


def form(title, slug, **extra):
    return w("questionnaire_responses", title, {"questionnaire_slug": slug, **extra})


def page(key, title, icon, *columns):
    return {
        "key": key,
        "kind": "custom",
        "title": title,
        "icon": icon,
        "columns": [{"span": s, "widgets": ws} for s, ws in columns],
    }


def system(*keys):
    return [{"key": k, "kind": "system"} for k in keys]


ACTIVE = ["planned", "in_progress", "on_hold"]

# ---------- Measurements ----------
SBP = code("8480-6", "Systolic blood pressure")
DBP = code("8462-4", "Diastolic blood pressure")
WEIGHT = code("29463-7", "Body weight")
HEIGHT = code("8302-2", "Body height")
LENGTH = code("8306-3", "Body height --lying (length)")
HEAD = code("9843-4", "Head Occipital-frontal circumference")
MUAC = code("56072-2", "Circumference Mid upper arm")
HB = code("718-7", "Hemoglobin [Mass/volume] in Blood")
FUNDAL = code("11881-0", "Uterus Fundal height Tape measure")
FHR = code("55283-6", "Fetal Heart rate")
GA = code("18185-9", "Gestational age")
URINE_PROT = code("20454-5", "Protein [Presence] in Urine by Test strip")
GLUCOSE_FAST = code("1558-6", "Fasting glucose [Mass/volume] in Serum or Plasma")
OGTT_2H = code("1518-0", "Glucose [Mass/volume] in Serum or Plasma --2 hours post 75 g glucose PO")
TEMP = code("8310-5", "Body temperature")
HR = code("8867-4", "Heart rate")
RR = code("9279-1", "Respiratory rate")
SPO2 = code("59408-5", "Oxygen saturation in Arterial blood by Pulse oximetry")
BILI = code("1975-2", "Bilirubin.total [Mass/volume] in Serum or Plasma")
EPDS = code("71354-5", "Edinburgh Postnatal Depression Scale [EPDS] total score")
BIRTH_WEIGHT = code("8339-4", "Birth weight Measured")

UNIT = {
    "mmhg": code("mm[Hg]", "mmHg", "http://unitsofmeasure.org"),
    "kg": code("kg", "kg", "http://unitsofmeasure.org"),
    "g": code("g", "g", "http://unitsofmeasure.org"),
    "cm": code("cm", "cm", "http://unitsofmeasure.org"),
    "gdl": code("g/dL", "g/dL", "http://unitsofmeasure.org"),
    "bpm": code("/min", "/min", "http://unitsofmeasure.org"),
    "c": code("Cel", "°C", "http://unitsofmeasure.org"),
    "pct": code("%", "%", "http://unitsofmeasure.org"),
    "mgdl": code("mg/dL", "mg/dL", "http://unitsofmeasure.org"),
    "ml": code("mL", "mL", "http://unitsofmeasure.org"),
    "wk": code("wk", "weeks", "http://unitsofmeasure.org"),
}

# WHO / national thresholds, as flags only (clinical decisions stay with staff).
SBP_RANGES = [{"ranges": [
    rng("Severe hypertension", 160, None, True),
    rng("Hypertension", 140, 159, True),
    rng("Normal", None, 139)]}]
DBP_RANGES = [{"ranges": [
    rng("Severe hypertension", 110, None, True),
    rng("Hypertension", 90, 109, True),
    rng("Normal", None, 89)]}]
HB_PREG = [{"title": "Pregnancy (WHO)", "ranges": [
    rng("Severe anaemia", None, 6.9, True),
    rng("Moderate anaemia", 7, 9.9, True),
    rng("Mild anaemia", 10, 10.9, True),
    rng("Normal", 11, None)]}]
HB_POSTPARTUM = [{"title": "Postpartum", "ranges": [
    rng("Severe anaemia", None, 7.9, True),
    rng("Moderate anaemia", 8, 10.9, True),
    rng("Normal", 11, None)]}]
HB_CHILD = [{"title": "6–59 months (WHO)", "conditions": [age(6, 59, "months")], "ranges": [
    rng("Severe anaemia", None, 6.9, True),
    rng("Moderate anaemia", 7, 9.9, True),
    rng("Mild anaemia", 10, 10.9, True),
    rng("Normal", 11, None)]}]
MUAC_MOTHER = [{"ranges": [rng("Undernourished", None, 22.9, True), rng("Normal", 23, None)]}]
MUAC_CHILD = [{"title": "6–59 months (WHO 2023)", "conditions": [age(6, 59, "months")], "ranges": [
    rng("Severe wasting (SAM)", None, 11.4, True),
    rng("Moderate wasting (MAM)", 11.5, 12.4, True),
    rng("Normal", 12.5, None)]}]
FHR_RANGES = [{"ranges": [
    rng("Bradycardia", None, 109, True), rng("Normal", 110, 160), rng("Tachycardia", 161, None, True)]}]
NB_TEMP = [{"ranges": [
    rng("Severe hypothermia", None, 31.9, True),
    rng("Hypothermia", 32, 36.4, True),
    rng("Normal", 36.5, 37.5),
    rng("Fever", 37.6, None, True)]}]
MOTHER_TEMP = [{"ranges": [rng("Normal", None, 37.9), rng("Fever: think sepsis", 38, None, True)]}]
CHILD_RR = [
    {"title": "Under 2 months", "conditions": [age(0, 59, "days")],
     "ranges": [rng("Fast breathing", 60, None, True), rng("Normal", None, 59)]},
    {"title": "2–11 months", "conditions": [age(2, 11, "months")],
     "ranges": [rng("Fast breathing", 50, None, True), rng("Normal", None, 49)]},
    {"title": "12–59 months", "conditions": [age(12, 59, "months")],
     "ranges": [rng("Fast breathing", 40, None, True), rng("Normal", None, 39)]},
]
SPO2_RANGES = [{"ranges": [rng("Hypoxaemia", None, 89, True), rng("Normal", 90, None)]}]
BLOOD_LOSS_RANGES = [{"ranges": [
    rng("PPH: start MOTIVE bundle", 500, None, True),
    rng("Trigger: reassess", 300, 499, True),
    rng("Expected", None, 299)]}]
EPDS_RANGES = [{"ranges": [
    rng("Probable depression: refer", 13, None, True),
    rng("Possible depression: rescreen", 10, 12, True),
    rng("Low", None, 9)]}]
URINE_RANGES = None  # coded result, shown as recorded

# ---------- Shared widgets ----------
MOTHER_VITALS = w("vitals", "Mother's vitals and labs", {"rows": [
    row("Systolic BP", [SBP], UNIT["mmhg"], 0, SBP_RANGES),
    row("Diastolic BP", [DBP], UNIT["mmhg"], 0, DBP_RANGES),
    row("Weight", [WEIGHT], UNIT["kg"], 1),
    row("MUAC", [MUAC], UNIT["cm"], 1, MUAC_MOTHER),
    row("Haemoglobin", [HB], UNIT["gdl"], 1, HB_PREG),
    row("Gestational age", [GA], UNIT["wk"], 0),
    row("Fundal height", [FUNDAL], UNIT["cm"], 0),
    row("Fetal heart rate", [FHR], UNIT["bpm"], 0, FHR_RANGES),
    row("Urine protein", [URINE_PROT]),
    row("Fasting glucose", [GLUCOSE_FAST], UNIT["mgdl"], 0, [{"ranges": [
        rng("Diabetes in pregnancy", 126, None, True), rng("GDM range", 92, 125, True), rng("Normal", None, 91)]}]),
    row("OGTT 2 h", [OGTT_2H], UNIT["mgdl"], 0, [{"ranges": [
        rng("GDM (DIPSI ≥140)", 140, None, True), rng("Normal", None, 139)]}]),
]})

ANC_TRENDS = w("observation_chart", "Pregnancy trends", {"columns": 2, "height": 220, "charts": [
    {"id": "bp", "title": "Blood pressure", "type": "range", "unit": UNIT["mmhg"], "series": [
        {"label": "Systolic", "role": "high", "codes": [SBP], "qualified_ranges": SBP_RANGES},
        {"label": "Diastolic", "role": "low", "codes": [DBP], "qualified_ranges": DBP_RANGES}]},
    {"id": "hb", "title": "Haemoglobin", "unit": UNIT["gdl"], "precision": 1,
     "series": [{"label": "Hb", "codes": [HB], "qualified_ranges": HB_PREG}]},
    {"id": "weight", "title": "Weight gain", "unit": UNIT["kg"], "precision": 1,
     "series": [{"label": "Weight", "codes": [WEIGHT]}]},
    {"id": "fundal", "title": "Fundal height", "unit": UNIT["cm"],
     "series": [{"label": "Fundal height", "codes": [FUNDAL]}]},
]})

SUPPLEMENTS = w("current_medications", "Supplements and medicines (IFA/MMS, calcium, aspirin, deworming)",
                {"sources": "both"})
CHILD_SUPPLEMENTS = w("current_medications", "Supplements (vitamin D/A, iron, ORS-zinc, deworming)",
                      {"sources": "both"})
RISK = w("care_mch_fe.risk_tags", "Risk flags")
TIMELINE = w("care_mch_fe.pregnancy_timeline", "Pregnancy timeline")
FAMILY = w("care_mch_fe.mother_baby", "Mother and baby")
LCG = w("care_mch_fe.labour_care_guide", "Labour Care Guide")
SUMMARY = w("encounter_summary")

# ---------- 1. Antenatal care ----------
anc = {
    "name": "MCH · Antenatal care",
    "description": "WHO 8-contact ANC model: risk screening, HRP tracking, supplements, birth preparedness.",
    "status": "active",
    "template": {"schema_version": 2, "pages": [
        page("anc_contact", "ANC contact", "heart-pulse",
             (8, [w("quick_actions"), TIMELINE, MOTHER_VITALS, ANC_TRENDS,
                  form("ANC contact (WHO DAK)", "mch-anc-contact"),
                  form("Lab results (Hb, glucose, HIV, syphilis)", "mch-anc-labs"),
                  form("High-risk pregnancy screen", "mch-anc-hrp-screen", include_other_encounters=True)]),
             (4, [SUMMARY, RISK, SUPPLEMENTS,
                  w("service_requests", "Investigations (USG, blood group, HIV/syphilis/HBsAg, OGTT)"),
                  w("recent_encounters", "ANC contacts so far (target 8)", {"exclude_current": True, "limit": 8}),
                  w("referrals"), w("allergies"), w("diagnosis", "Pregnancy conditions")])),
        page("registration", "Pregnancy registration", "clipboard-list",
             (8, [form("Pregnancy registration (LMP, EDD, obstetric history)", "mch-anc-registration",
                       include_other_encounters=True),
                  form("Previous pregnancies (G/P/A/L, past C-section, PPH, stillbirth)", "mch-obstetric-history",
                       include_other_encounters=True)]),
             (4, [RISK, w("care_team", "Continuity team (ASHA / ANM / MO / OBG)")])),
        page("birth_plan", "Birth preparedness", "map-pin",
             (8, [form("Birth preparedness and complication readiness", "mch-birth-plan",
                       include_other_encounters=True),
                  form("Counselling: nutrition, danger signs, family planning, breastfeeding", "mch-anc-counselling")]),
             (4, [w("referrals", "Planned facility / referral"), w("care_team")])),
        *system("immunizations", "service_requests", "diagnostic_reports", "medicines", "notes", "files"),
    ], "history_pages": [
        page("pregnancy_record", "Pregnancy record", "baby",
             (8, [TIMELINE, ANC_TRENDS, form("All ANC contacts", "mch-anc-contact", include_other_encounters=True)]),
             (4, [RISK, FAMILY, w("recent_encounters", "Contacts", {"limit": 20}), SUPPLEMENTS,
                  w("diagnosis", "Conditions"), w("allergies")])),
        *system("responses", "diagnostic_reports", "diagnoses", "medications", "immunizations", "allergies"),
    ]},
}

# ---------- 2. Labour and birth ----------
LABOUR_VITALS = w("vitals", "Mother's observations in labour", {"rows": [
    row("Systolic BP", [SBP], UNIT["mmhg"], 0, SBP_RANGES),
    row("Diastolic BP", [DBP], UNIT["mmhg"], 0, DBP_RANGES),
    row("Pulse", [HR], UNIT["bpm"], 0, [{"ranges": [rng("Tachycardia: shock?", 110, None, True), rng("Normal", None, 109)]}]),
    row("Temperature", [TEMP], UNIT["c"], 1, MOTHER_TEMP),
    row("Fetal heart rate", [FHR], UNIT["bpm"], 0, FHR_RANGES),
]})
LABOUR_CHART = w("observation_chart", "Fetal heart and BP", {"columns": 2, "height": 200, "charts": [
    {"id": "fhr", "title": "Fetal heart rate", "unit": UNIT["bpm"], "yAxis": {"min": 80, "max": 200},
     "series": [{"label": "FHR", "codes": [FHR], "qualified_ranges": FHR_RANGES}]},
    {"id": "mbp", "title": "Mother's blood pressure", "type": "range", "unit": UNIT["mmhg"], "series": [
        {"label": "Systolic", "role": "high", "codes": [SBP], "qualified_ranges": SBP_RANGES},
        {"label": "Diastolic", "role": "low", "codes": [DBP], "qualified_ranges": DBP_RANGES}]},
]})
labour = {
    "name": "MCH · Labour and birth",
    "description": "WHO Labour Care Guide, PPH early detection (calibrated drape) and E-MOTIVE bundle, essential newborn care.",
    "status": "active",
    "template": {"schema_version": 2, "pages": [
        page("labour", "Labour", "activity",
             (8, [w("quick_actions"), LCG, LABOUR_CHART, LABOUR_VITALS,
                  form("Supportive care (companion, mobility, pain relief, fluids)", "mch-labour-supportive-care")]),
             (4, [SUMMARY, RISK, TIMELINE, w("current_medications", "Uterotonics and labour medicines"),
                  w("care_team", "Birth team"), w("locations"), w("referrals"),
                  form("ANC summary", "mch-anc-contact", include_other_encounters=True, limit=1)])),
        page("birth", "Birth and third stage", "baby",
             (8, [form("Birth record (mode, time, AMTSL, cord clamping)", "mch-birth-record"),
                  form("PPH: E-MOTIVE bundle checklist", "mch-pph-emotive",
                       ),
                  form("Essential newborn care (skin-to-skin, breastfeeding within 1 h, vitamin K)",
                       "mch-essential-newborn-care")]),
             (4, [FAMILY, RISK, w("service_requests", "Blood, labs"), w("encounter_actions")])),
        *system("medicines", "service_requests", "notes", "files", "consents"),
    ]},
}

# ---------- 3. Postnatal dyad (mother side) ----------
pnc_mother = {
    "name": "MCH · Postnatal care (mother)",
    "description": "WHO 2022 postnatal care: at least 4 contacts to 6 weeks; PPH, sepsis, hypertension, anaemia, mental health, family planning.",
    "status": "active",
    "template": {"schema_version": 2, "pages": [
        page("pnc", "Postnatal contact", "heart-handshake",
             (8, [w("quick_actions"),
                  w("vitals", "Mother's vitals and screens", {"rows": [
                      row("Systolic BP", [SBP], UNIT["mmhg"], 0, SBP_RANGES),
                      row("Diastolic BP", [DBP], UNIT["mmhg"], 0, DBP_RANGES),
                      row("Temperature", [TEMP], UNIT["c"], 1, MOTHER_TEMP),
                      row("Pulse", [HR], UNIT["bpm"], 0),
                      row("Haemoglobin", [HB], UNIT["gdl"], 1, HB_POSTPARTUM),
                      row("EPDS score", [EPDS], None, 0, EPDS_RANGES)]}),
                  form("Postnatal contact: mother (bleeding, involution, perineum, breasts)", "mch-pnc-mother"),
                  form("Mental health screen (EPDS / PHQ-9)", "mch-pnc-mental-health"),
                  form("Family planning counselling and method", "mch-family-planning")]),
             (4, [SUMMARY, RISK, FAMILY, TIMELINE,
                  w("recent_encounters", "Postnatal contacts (24 h, 48–72 h, 7–14 d, 6 wk)",
                    {"exclude_current": True, "limit": 6}),
                  w("current_medications", "IFA, calcium, contraception"),
                  form("Birth record", "mch-birth-record", include_other_encounters=True, limit=1),
                  w("referrals"), w("diagnosis")])),
        *system("immunizations", "medicines", "service_requests", "notes", "files"),
    ]},
}

# ---------- 4. Newborn and small/sick newborn ----------
NB_VITALS = w("vitals", "Newborn vitals", {"rows": [
    row("Weight", [WEIGHT], UNIT["kg"], 3),
    row("Temperature", [TEMP], UNIT["c"], 1, NB_TEMP),
    row("Respiratory rate", [RR], UNIT["bpm"], 0, CHILD_RR),
    row("Heart rate", [HR], UNIT["bpm"], 0, [{"ranges": [
        rng("Bradycardia", None, 99, True), rng("Normal", 100, 180), rng("Tachycardia", 181, None, True)]}]),
    row("SpO2", [SPO2], UNIT["pct"], 0, SPO2_RANGES),
    row("Serum bilirubin", [BILI], UNIT["mgdl"], 1),
]})
newborn = {
    "name": "MCH · Newborn and KMC",
    "description": "Postnatal newborn contacts, possible serious bacterial infection (PSBI) signs, jaundice, immediate KMC for preterm/LBW (WHO 2022).",
    "status": "active",
    "template": {"schema_version": 2, "pages": [
        page("newborn", "Newborn contact", "baby",
             (8, [w("quick_actions"), NB_VITALS,
                  w("care_growth_fe.growth_chart", "Early growth",
                    {"indicators": ["weight_for_age", "length_for_age", "head_circumference_for_age"]}),
                  form("Newborn check: danger signs (PSBI), cord, eyes, skin, jaundice", "mch-newborn-check"),
                  form("Growth measurements", "mch-growth-measurements"),
                  form("Breastfeeding assessment", "mch-breastfeeding-assessment")]),
             (4, [SUMMARY, RISK, FAMILY,
                  w("recent_encounters", "Newborn contacts", {"exclude_current": True, "limit": 6}),
                  w("current_medications", "Vitamin K, antibiotics, supplements"),
                  w("referrals", "SNCU / NBSU referral"), w("diagnosis")])),
        page("kmc", "Kangaroo mother care", "hand-heart",
             (8, [form("KMC session log (hours skin-to-skin, feeds)", "mch-kmc-log", include_other_encounters=True),
                  w("observation_chart", "Weight and temperature", {"columns": 2, "height": 200, "charts": [
                      {"id": "nbw", "title": "Daily weight", "unit": UNIT["kg"], "precision": 3,
                       "series": [{"label": "Weight", "codes": [WEIGHT]}]},
                      {"id": "nbt", "title": "Temperature", "unit": UNIT["c"], "precision": 1,
                       "series": [{"label": "Temp", "codes": [TEMP], "qualified_ranges": NB_TEMP}]}]})]),
             (4, [w("care_team", "KMC providers (mother, father, family)"), w("locations")])),
        *system("immunizations", "medicines", "service_requests", "observations", "notes", "files"),
    ]},
}

# ---------- 5. Well child 0–5 y (extends the demo video) ----------
CHILD_VITALS = w("vitals", "Growth measurements and screens", {"rows": [
    row("Weight", [WEIGHT], UNIT["kg"], 2),
    row("Length / height", [LENGTH, HEIGHT], UNIT["cm"], 1),
    row("Head circumference", [HEAD], UNIT["cm"], 1),
    row("MUAC", [MUAC], UNIT["cm"], 1, MUAC_CHILD),
    row("Haemoglobin", [HB], UNIT["gdl"], 1, HB_CHILD),
    row("Temperature", [TEMP], UNIT["c"], 1),
    row("Respiratory rate", [RR], UNIT["bpm"], 0, CHILD_RR),
]})
well_child = {
    "name": "MCH · Well child (0–5 years)",
    "description": "Growth on WHO curves, wasting/MUAC, development (GSED), feeding, immunization, IMNCI sick-child pathway.",
    "status": "active",
    "template": {"schema_version": 2, "pages": [
        page("well_baby", "Well-baby visit", "baby",
             (8, [w("care_growth_fe.growth_chart", "Growth charts",
                    {"indicators": ["weight_for_age", "length_for_age", "head_circumference_for_age"]}),
                  CHILD_VITALS,
                  form("Growth measurements", "mch-growth-measurements"),
                  form("Developmental milestones (GSED short form)", "mch-development-gsed"),
                  form("Feeding and nutrition counselling", "mch-child-feeding")]),
             (4, [RISK, FAMILY,
                  CHILD_SUPPLEMENTS, w("recent_encounters", "Visits", {"limit": 10}),
                  w("allergies"), w("diagnosis", "Problems")])),
        page("sick_child", "Sick child (IMNCI)", "thermometer",
             (8, [w("quick_actions"),
                  form("IMNCI assessment: general danger signs, cough, diarrhoea, fever, malnutrition",
                       "mch-imnci-assessment"),
                  CHILD_VITALS]),
             (4, [RISK, w("current_medications", "Treatment (ORS-zinc, amoxicillin, antimalarial)"),
                  w("referrals", "Urgent referral"), w("service_requests")])),
        page("nutrition", "Nutrition (wasting)", "apple",
             (8, [w("care_growth_fe.growth_chart", "Weight and BMI",
                    {"indicators": ["weight_for_age", "bmi_for_age"]}),
                  form("Wasting / nutritional oedema assessment and appetite test", "mch-wasting-assessment"),
                  form("Outpatient therapeutic feeding follow-up", "mch-otp-followup",
                       include_other_encounters=True)]),
             (4, [w("vitals", "MUAC", {"rows": [row("MUAC", [MUAC], UNIT["cm"], 1, MUAC_CHILD)]}),
                  CHILD_SUPPLEMENTS, w("referrals", "NRC referral")])),
        *system("immunizations", "observations", "medicines", "notes", "files"),
    ], "history_pages": [
        page("child_record", "Child health record", "baby",
             (8, [w("care_growth_fe.growth_chart", "Growth since birth"),
                  form("Development over time", "mch-development-gsed", include_other_encounters=True)]),
             (4, [FAMILY, RISK, w("recent_encounters", "Visits", {"limit": 20}), CHILD_SUPPLEMENTS,
                  w("diagnosis"), w("allergies")])),
        *system("immunizations", "responses", "diagnoses", "medications", "allergies"),
    ]},
}

WORKSPACES = [anc, labour, pnc_mother, newborn, well_child]

if __name__ == "__main__":
    out = sys.argv[1]
    with open(out, "w") as f:
        json.dump(WORKSPACES, f, indent=2, ensure_ascii=False)
    print("wrote", out, len(WORKSPACES))
