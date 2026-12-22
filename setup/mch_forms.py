"""The mother-and-child (MCH) forms, as CARE questionnaire definitions.

Modelled the FHIR way on core CARE, with no backend plugin:

* Every clinical reading with a LOINC code is recorded as an Observation, so
  the core vitals, observation chart and growth widgets read it.
* Risk is raised by questionnaire actions, run by CARE when a form is
  submitted: a condition over the answers (``q_<link_id>``) tags the patient
  or encounter, raises the encounter priority and shows the next step from the
  Indian guidelines (MoHFW, FOGSI, IAP) to the person who submitted the form.
* Inputs that an action reads are required, so an action never meets a blank
  answer (CARE fails the submission when a condition names one).

Tag ids differ on each CARE instance, so an action names a tag by key
(``@tag:<key>``); install.py creates the tags in TAGS and fills in the ids.
"""

from uuid import NAMESPACE_URL, uuid5

LOINC = "http://loinc.org"
UCUM = "http://unitsofmeasure.org"


def _code(code, display):
    return {"system": LOINC, "code": code, "display": display}


def _unit(code, display):
    return {"system": UCUM, "code": code, "display": display}


SBP = _code("8480-6", "Systolic blood pressure")
DBP = _code("8462-4", "Diastolic blood pressure")
WEIGHT = _code("29463-7", "Body weight")
HEIGHT = _code("8302-2", "Body height")
LENGTH = _code("8306-3", "Body height --lying (length)")
HEAD = _code("9843-4", "Head Occipital-frontal circumference")
MUAC = _code("56072-2", "Circumference Mid upper arm")
HB = _code("718-7", "Hemoglobin [Mass/volume] in Blood")
FUNDAL = _code("11881-0", "Uterus Fundal height Tape measure")
FHR = _code("55283-6", "Fetal Heart rate")
GA = _code("18185-9", "Gestational age")
GLUCOSE_FAST = _code("1558-6", "Fasting glucose [Mass/volume] in Serum or Plasma")
OGTT_2H = _code(
    "1518-0", "Glucose [Mass/volume] in Serum or Plasma --2 hours post 75 g glucose PO"
)
TEMP = _code("8310-5", "Body temperature")
HR = _code("8867-4", "Heart rate")
RR = _code("9279-1", "Respiratory rate")
SPO2 = _code("59408-5", "Oxygen saturation in Arterial blood by Pulse oximetry")
EPDS = _code("71354-5", "Edinburgh Postnatal Depression Scale [EPDS] total score")
BIRTH_WEIGHT = _code("8339-4", "Birth weight Measured")
LMP = _code("8665-2", "Last menstrual period start date")
EDD = _code("11778-8", "Delivery date Estimated")
GRAVIDA = _code("11996-6", "[#] Pregnancies")
PARITY = _code("11977-6", "[#] Parity")
GA_BIRTH = _code("76516-4", "Gestational age at birth")

MMHG = _unit("mm[Hg]", "mmHg")
KG = _unit("kg", "kg")
CM = _unit("cm", "cm")
GDL = _unit("g/dL", "g/dL")
PER_MIN = _unit("/min", "/min")
CEL = _unit("Cel", "°C")
PCT = _unit("%", "%")
MGDL = _unit("mg/dL", "mg/dL")
WK = _unit("wk", "weeks")
SCORE = _unit("{score}", "score")


def _qid(slug, link_id):
    return str(uuid5(NAMESPACE_URL, f"https://ohc.network/care_mch/forms/{slug}/{link_id}"))


class _Form:
    def __init__(self, slug, title, description, subject="encounter"):
        self.slug = slug
        self.title = title
        self.description = description
        self.subject = subject
        self.questions = []
        self.actions = []

    def _add(self, link_id, text, type_, **extra):
        group = getattr(self, "_group", None)
        if group:
            link_id = f"{group['link_id']}__{link_id}"
        q = {"id": _qid(self.slug, link_id), "link_id": link_id, "text": text, "type": type_}
        q.update({k: v for k, v in extra.items() if v is not None})
        (group["questions"] if group else self.questions).append(q)
        return self

    def group(self, link_id, text, structured_type=None):
        """Start a group; questions added until end_group() go inside it.

        With ``structured_type`` (``<plugin>.<name>``) the group is a plugin's
        registered question group: the plugin draws the entry UI, and the
        children stay ordinary questions (and observations). Their link ids
        are ``<group>__<field>``, as CARE's group registry scopes them.
        """
        q = {"id": _qid(self.slug, link_id), "link_id": link_id, "text": text, "type": "group", "questions": []}
        if structured_type:
            q["structured_type"] = structured_type
        self.questions.append(q)
        self._group = q
        return self

    def end_group(self):
        self._group = None
        return self

    def num(self, link_id, text, code=None, unit=None, integer=False, required=False):
        extra = {"required": required or None}
        if code:
            extra.update(code=code, is_observation=True, collect_time=True)
        if unit:
            extra["unit"] = unit
        return self._add(link_id, text, "integer" if integer else "decimal", **extra)

    def choice(self, link_id, text, options, repeats=False, required=False):
        return self._add(
            link_id,
            text,
            "choice",
            answer_option=[{"value": o} for o in options],
            repeats=repeats or None,
            required=required or None,
        )

    def yes(self, link_id, text, required=False):
        return self._add(link_id, text, "boolean", required=required or None)

    def text(self, link_id, text, long=False):
        return self._add(link_id, text, "text" if long else "string")

    def date(self, link_id, text, required=False, code=None):
        extra = {"required": required or None}
        if code:
            extra.update(code=code, is_observation=True)
        return self._add(link_id, text, "date", **extra)

    def act(self, condition, *instructions):
        """A submit-time action: when ``condition`` holds, run the instructions."""
        self.actions.append({"condition": condition, "instructions": list(instructions)})
        return self

    def datetime(self, link_id, text, required=False):
        return self._add(link_id, text, "dateTime", required=required or None)

    def payload(self):
        return {
            "slug": self.slug,
            "title": self.title,
            "description": self.description,
            "status": "active",
            "subject_type": self.subject,
            "version": "1.0",
            "questions": self.questions,
            "actions": self.actions,
        }


# Patient tags mark the groups a team follows over months (cohorts). A clinical
# finding is a detected issue on the encounter instead (issue() below).
# Created per facility by install.py.
TAGS = {
    "high_risk_pregnancy": ("High-risk pregnancy", "PMSMA high-risk factor or raised BP in pregnancy", "#dc2626"),
    "small_baby": ("Small or preterm baby", "Under 2.5 kg or under 37 weeks: kangaroo mother care", "#0891b2"),
}


def tag(key):
    return {"slug": "tag_patient", "params": {"tag": f"@tag:{key}"}, "context": "patient"}


def issue(severity, note):
    """Raise a detected issue on the encounter (FHIR DetectedIssue, observation alert)."""
    return {"slug": "create_detected_issue", "params": {"severity": severity, "note": note}, "context": "encounter"}


def priority(level):
    return {"slug": "set_encounter_priority", "params": {"priority": level}, "context": "encounter"}


def say(message):
    return {"slug": "show_message", "params": {"message": message}, "context": "self"}


def any_of(var, *values):
    """``var`` equals one of ``values`` (CARE's expressions allow no list literals)."""
    return "(" + " or ".join(f'{var} == "{v}"' for v in values) + ")"


def v(link_id):
    """A numeric answer in a condition. CARE's form sends numbers without a unit
    (the observation takes the question's unit), so the answer is a plain number."""
    return f"q_{link_id}"


PROTEINURIA = any_of("q_urine_protein", "1+", "2+", "3+")
RAISED_BP = f"({v('sbp')} >= 140 or {v('dbp')} >= 90)"

YES_NO_ASSESSED = ["Normal", "Abnormal", "Not assessed"]
DANGER_SIGNS_PREGNANCY = [
    "Vaginal bleeding",
    "Severe headache",
    "Blurred vision",
    "Convulsions",
    "Severe abdominal pain",
    "Fever",
    "Reduced fetal movements",
    "Swelling of face or hands",
    "Breathlessness",
    "Leaking fluid",
    "None",
]
PMSMA_HRP = [
    "Age under 18 or over 35",
    "Height under 145 cm",
    "Severe anaemia (Hb under 7)",
    "Hypertension or pre-eclampsia",
    "Diabetes or GDM",
    "Previous caesarean section",
    "Previous stillbirth or neonatal death",
    "Previous PPH",
    "Previous preterm birth",
    "Three or more abortions",
    "Grand multipara (4 or more births)",
    "Twin or multiple pregnancy",
    "Malpresentation",
    "Antepartum haemorrhage",
    "HIV, syphilis or hepatitis B positive",
    "Heart, kidney, liver or thyroid disease",
    "Tuberculosis or malaria",
    "Rh negative",
    "Low MUAC (under 23 cm)",
    "Birth interval under 18 months",
    "None",
]
PE_HIGH = [
    "Pre-eclampsia in a past pregnancy",
    "Chronic hypertension",
    "Diabetes",
    "Kidney disease",
    "Autoimmune disease",
    "Multiple pregnancy",
]
PE_MODERATE = [
    "First pregnancy",
    "Age 35 or more",
    "BMI over 30",
    "Mother or sister had pre-eclampsia",
    "Pregnancy interval over 10 years",
]


def _forms():
    forms = []

    f = _Form("mch-anc-registration", "Pregnancy registration", "LMP, EDD and booking details.")
    f.date("lmp", "Last menstrual period (LMP)", code=LMP).date("edd", "Expected date of delivery (EDD)", required=True, code=EDD)
    f.choice("dating_method", "EDD dated by", ["LMP", "Ultrasound", "Both"])
    f.num("gravida", "Gravida", GRAVIDA, integer=True, required=True).num("parity", "Parity", PARITY, integer=True, required=True)
    f.num("abortions", "Abortions", integer=True).num("living_children", "Living children", integer=True)
    f.num("booking_height", "Height", HEIGHT, CM)
    f.choice("blood_group", "Blood group", ["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-", "Unknown"])
    f.text("husband_name", "Husband or partner").text("asha_name", "ASHA or ANM")
    f.text("rch_id", "RCH / MCP card number")
    forms.append(f)

    f = _Form("mch-obstetric-history", "Previous pregnancies", "Past obstetric events that raise risk.")
    f.yes("prev_csection", "Previous caesarean section")
    f.yes("prev_pph", "Previous postpartum haemorrhage")
    f.yes("prev_preeclampsia", "Previous pre-eclampsia or eclampsia")
    f.yes("prev_stillbirth", "Previous stillbirth or neonatal death")
    f.yes("prev_preterm", "Previous preterm birth")
    f.yes("prev_lbw", "Previous low birth weight baby")
    f.num("birth_interval_months", "Months since last birth", integer=True)
    f.text("history_notes", "Notes", long=True)
    forms.append(f)

    f = _Form("mch-anc-contact", "ANC visit", "One antenatal visit (MoHFW: at least 4; PMSMA check on the 9th of each month).")
    f.num("contact_number", "ANC visit number", integer=True)
    f.yes("pmsma", "PMSMA check (9th of the month, by a doctor)")
    f.num("ga_weeks", "Gestational age", GA, WK)
    f.num("sbp", "Systolic BP", SBP, MMHG, required=True).num("dbp", "Diastolic BP", DBP, MMHG, required=True)
    f.num("weight", "Weight", WEIGHT, KG).num("muac", "MUAC", MUAC, CM)
    f.num("fundal_height", "Fundal height", FUNDAL, CM)
    f.num("fhr", "Fetal heart rate", FHR, PER_MIN)
    f.choice("fetal_movements", "Fetal movements", ["Normal", "Reduced", "Absent", "Not yet felt"])
    f.choice("urine_protein", "Urine protein (dipstick)", ["Nil", "Trace", "1+", "2+", "3+"], required=True)
    f.choice("danger_signs", "Danger signs today", DANGER_SIGNS_PREGNANCY, repeats=True, required=True)
    f.text("plan", "Assessment and plan", long=True).date("next_visit", "Next contact")
    f.act(
        f"{v('sbp')} >= 160 or {v('dbp')} >= 110",
        issue("high", "Severe hypertension in pregnancy: BP 160/110 or more"), tag("high_risk_pregnancy"), priority("emergency"),
        say("Severe hypertension in pregnancy. Give oral labetalol or nifedipine now; if pre-eclampsia, give the MgSO4 loading dose (4 g IV + 10 g IM) before referral, and refer to an FRU (MoHFW, FOGSI)."),
    )
    f.act(
        f"{RAISED_BP} and {PROTEINURIA}",
        issue("high", "Possible pre-eclampsia: BP 140/90 or more with proteinuria"), tag("high_risk_pregnancy"), priority("urgent"),
        say("Possible pre-eclampsia: BP 140/90 or more with proteinuria. Check for severe features (headache, blurred vision, epigastric pain); give MgSO4 if severe and refer to an FRU for timely birth."),
    )
    f.act(
        f"{RAISED_BP} and not {PROTEINURIA}",
        tag("high_risk_pregnancy"),
        say("Raised BP in pregnancy (gestational hypertension). Recheck in 4 hours, test urine protein at every visit, and have a medical officer review it this week."),
    )
    f.act(
        '"None" not in q_danger_signs',
        priority("urgent"),
        say("Danger signs reported. Assess now and refer if they do not settle."),
    )
    forms.append(f)

    f = _Form("mch-anc-labs", "ANC lab results", "Haemoglobin and infection screening in pregnancy.")
    f.num("hb", "Haemoglobin", HB, GDL, required=True)
    f.choice("hiv", "HIV test", ["Negative", "Positive", "Not done"])
    f.choice("syphilis", "Syphilis test", ["Negative", "Positive", "Not done"])
    f.act(
        f"{v('hb')} < 7",
        issue("high", "Severe anaemia in pregnancy: Hb under 7 g/dL"), tag("high_risk_pregnancy"), priority("urgent"),
        say("Severe anaemia (Hb under 7 g/dL). Refer to an FRU: IV iron (FCM or iron sucrose), or blood transfusion if after 34 weeks or symptomatic, and plan birth at a facility with blood (Anaemia Mukt Bharat)."),
    )
    f.act(
        f"{v('hb')} >= 7 and {v('hb')} < 10",
        issue("moderate", "Moderate anaemia in pregnancy: Hb 7 to 9.9 g/dL"),
        say("Moderate anaemia. Treatment dose: 2 IFA tablets a day, or IV iron (FCM or iron sucrose) in the 2nd or 3rd trimester; deworm with albendazole after the 1st trimester; recheck Hb in 4 weeks (Anaemia Mukt Bharat)."),
    )
    f.act(
        f"{v('hb')} >= 10 and {v('hb')} < 11",
        issue("low", "Mild anaemia in pregnancy: Hb 10 to 10.9 g/dL"),
        say("Mild anaemia. Give 2 IFA tablets a day, counsel on iron-rich food, and recheck Hb in 4 weeks (Anaemia Mukt Bharat)."),
    )
    forms.append(f)

    f = _Form("mch-gdm-dipsi", "GDM screen (DIPSI)", "MoHFW 2018: 75 g oral glucose, fasting or not, and plasma glucose at 2 hours.")
    f.choice("dipsi_visit", "Test at", ["First ANC visit", "24 to 28 weeks", "Repeat"])
    f.num("dipsi_2h", "Plasma glucose 2 hours after 75 g glucose", OGTT_2H, MGDL, required=True)
    f.act(
        f"{v('dipsi_2h')} >= 140",
        issue("moderate", "Gestational diabetes: DIPSI 2-hour glucose 140 mg/dL or more"), tag("high_risk_pregnancy"),
        say("GDM (2-hour glucose 140 or more). Start medical nutrition therapy and check 2-hour post-meal glucose in 2 weeks; if it stays 120 or more, start insulin and plan birth at a facility (MoHFW GDM guidelines 2018)."),
    )
    forms.append(f)

    f = _Form("mch-anc-hrp-screen", "High-risk pregnancy screen", "PMSMA high-risk factors and pre-eclampsia risk.")
    f.choice("hrp_factors", "High-risk factors", PMSMA_HRP, repeats=True, required=True)
    f.choice("pe_high_risk", "Pre-eclampsia: high-risk factors", PE_HIGH + ["None"], repeats=True, required=True)
    f.choice("pe_moderate_risk", "Pre-eclampsia: moderate-risk factors", PE_MODERATE + ["None"], repeats=True)
    f.yes("aspirin_started", "Low-dose aspirin started (12 to 36 weeks)", required=True)
    f.yes("calcium_started", "Calcium started (from 14 weeks)")
    f.yes("gdm_screen_done", "GDM screen (DIPSI) done")
    f.act(
        '"None" not in q_hrp_factors',
        tag("high_risk_pregnancy"),
        say("High-risk pregnancy (PMSMA). Mark the MCP card, book the doctor's check on the 9th, and plan birth at an FRU that can manage the risk."),
    )
    f.act(
        '"None" not in q_pe_high_risk and q_aspirin_started == False',
        say("High pre-eclampsia risk and no aspirin yet. Start low-dose aspirin, 75 to 150 mg at bedtime, from 12 weeks to 36 weeks (FOGSI), and calcium 1 g a day from 14 weeks (MoHFW)."),
    )
    forms.append(f)

    f = _Form("mch-anc-counselling", "ANC counselling", "Counselling and supplements given.")
    f.choice(
        "topics",
        "Topics covered",
        ["Nutrition", "Danger signs", "Birth preparedness", "Breastfeeding", "Family planning", "Rest and work", "Tobacco and alcohol"],
        repeats=True,
    )
    f.choice("ifa_mms", "Iron and folic acid", ["IFA 1 a day (180 days)", "IFA 2 a day (treatment)", "IV iron (FCM or iron sucrose)", "None"])
    f.yes("calcium_given", "Calcium given (2 tablets a day)")
    f.choice("ifa_adherence", "Adherence since last contact", ["Good", "Partial", "Poor"])
    f.yes("deworming", "Albendazole 400 mg given (2nd trimester)")
    f.num("td_doses", "Td doses received", integer=True)
    forms.append(f)

    f = _Form("mch-birth-plan", "Birth preparedness", "Birth preparedness and complication readiness.")
    f.text("planned_facility", "Planned place of birth")
    f.choice("transport", "Transport arranged", ["108 ambulance", "Private vehicle", "Not yet"])
    f.text("companion", "Birth companion")
    f.yes("blood_donor", "Blood donor identified").yes("funds", "Money set aside")
    f.num("distance_km", "Distance to facility (km)")
    forms.append(f)

    f = _Form("mch-labour-care-guide", "Partograph entry", "One time point on the partograph (LaQshya: a partograph for every birth).")
    f.group("lcg", "Partograph", "care_mch_fe.labour_care_guide")
    f.datetime("lcg_time", "Time of assessment", required=True)
    f.yes("companion", "Companion present").yes("pain_relief", "Pain relief given")
    f.yes("oral_fluid", "Oral fluids taken").choice("posture", "Posture", ["Upright / mobile", "Supine"])
    f.num("fhr", "Baseline fetal heart rate", FHR, PER_MIN, required=True)
    f.choice("fhr_deceleration", "FHR deceleration", ["None", "Early", "Variable", "Late"], required=True)
    f.choice("amniotic_fluid", "Amniotic fluid", ["Intact", "Clear", "Meconium", "Blood-stained"])
    f.choice("fetal_position", "Fetal position", ["Occiput anterior", "Occiput posterior", "Occiput transverse"])
    f.choice("caput", "Caput", ["0", "+", "++", "+++"]).choice("moulding", "Moulding", ["0", "+", "++", "+++"])
    f.num("pulse", "Pulse", HR, PER_MIN)
    f.num("sbp", "Systolic BP", SBP, MMHG).num("dbp", "Diastolic BP", DBP, MMHG)
    f.num("temperature", "Temperature", TEMP, CEL)
    f.choice("urine_protein", "Urine protein", ["Nil", "Trace", "1+", "2+", "3+"])
    f.num("contractions_10min", "Contractions per 10 minutes", integer=True)
    f.num("contraction_duration", "Contraction duration (seconds)", integer=True)
    f.num("cervix_cm", "Cervical dilatation (cm)", integer=True)
    f.choice("descent", "Descent (fifths palpable)", ["5/5", "4/5", "3/5", "2/5", "1/5", "0/5"])
    f.text("oxytocin", "Oxytocin (U/L, drops/min)").text("medicine", "Other medicine")
    f.choice("assessment", "Assessment", ["Normal progress", "Crossed alert line", "Crossed action line", "Refer to FRU"], required=True)
    f.text("plan", "Plan", long=True)
    f.end_group()
    # The emergency action runs last, so its priority wins.
    f.act(
        'q_lcg__assessment != "Normal progress"',
        issue("moderate", "Partograph: labour is not progressing normally"), priority("urgent"),
        say("Labour is off the alert line. At the alert line: reassess, empty the bladder and plan; at the action line: decide on augmentation or caesarean section, or refer to an FRU now (MoHFW SBA)."),
    )
    f.act(
        f'{v("lcg__fhr")} < 120 or {v("lcg__fhr")} > 160 or q_lcg__fhr_deceleration == "Late"',
        issue("high", "Fetal distress: heart rate outside 120 to 160/min or late decelerations"), priority("emergency"),
        say("Fetal heart rate outside 120 to 160/min or late decelerations. Turn her on her left side, give oxygen and IV fluids, stop oxytocin, recheck in 15 minutes, and expedite birth or refer (MoHFW SBA)."),
    )
    forms.append(f)

    f = _Form("mch-labour-supportive-care", "Supportive care in labour", "Respectful care measures.")
    f.yes("companion", "Companion of choice present")
    f.yes("mobility", "Encouraged to move and choose position")
    f.yes("fluids", "Oral fluids and food allowed")
    f.choice("pain_relief", "Pain relief offered", ["Massage", "Warm compress", "Breathing", "Medication", "None"], repeats=True)
    f.yes("privacy", "Privacy maintained")
    forms.append(f)

    f = _Form("mch-birth-record", "Birth record", "Birth, third stage and the baby at birth.")
    f.datetime("birth_datetime", "Date and time of birth", required=True)
    f.choice("mode", "Mode of birth", ["Spontaneous vaginal", "Assisted vaginal", "Caesarean section"], required=True)
    f.choice("uterotonic", "Uterotonic for third stage", ["Oxytocin 10 IU IM", "Carbetocin", "Misoprostol", "None"])
    f.choice("cord_clamping", "Cord clamping", ["Delayed (1 to 3 minutes)", "Immediate"])
    f.choice("outcome", "Outcome", ["Live birth", "Fresh stillbirth", "Macerated stillbirth"])
    f.choice("baby_sex", "Baby's sex", ["Female", "Male", "Undetermined"])
    f.num("birth_weight", "Birth weight", BIRTH_WEIGHT, KG, required=True)
    f.num("ga_at_birth", "Gestation at birth (weeks)", integer=True, required=True)
    f.num("apgar_1", "Apgar at 1 minute", integer=True).num("apgar_5", "Apgar at 5 minutes", integer=True)
    f.yes("resuscitation", "Resuscitation needed (bag and mask)")
    f.num("blood_loss_ml", "Total blood loss (ml)", integer=True, required=True)
    f.act(
        'q_blood_loss_ml >= 1000 or (q_blood_loss_ml >= 500 and q_mode != "Caesarean section")',
        issue("high", "Postpartum haemorrhage: 500 ml or more after vaginal birth, 1000 ml or more after caesarean"), priority("emergency"),
        say("Postpartum haemorrhage. Call for help; massage the uterus; oxytocin 20 IU in 500 ml RL; two IV lines and fluids; examine for tears and retained placenta; tranexamic acid 1 g IV; catheterise; refer to an FRU with blood (MoHFW PPH guidelines)."),
    )
    f.act(
        f"{v('birth_weight')} < 2.5 or q_ga_at_birth < 37",
        issue("moderate", "Low birth weight or preterm baby: start kangaroo mother care"), tag("small_baby"),
        say("Low birth weight or preterm baby. Start KMC and breastfeeding now; under 1.8 kg or under 34 weeks, admit to the SNCU or KMC unit (MoHFW, NNF). Register the baby from the mother-baby card."),
    )
    forms.append(f)

    f = _Form("mch-pph-emotive", "PPH first response", "MoHFW first response to PPH, measured with a calibrated drape where available.")
    f.datetime("detected_at", "Time PPH detected")
    f.num("drape_ml", "Drape reading (ml)", integer=True)
    f.yes("massage", "Uterine massage", required=True).yes("oxytocics", "Oxytocin 20 IU infusion (or misoprostol)", required=True)
    f.yes("txa", "Tranexamic acid 1 g IV", required=True).yes("iv_fluids", "Two IV lines and fluids (RL or NS)", required=True)
    f.yes("examination", "Examined for tears and retained placenta")
    f.yes("escalation", "Referred to FRU or blood arranged")
    f.num("total_blood_loss_ml", "Total blood loss (ml)", integer=True)
    f.choice("pph_outcome", "Outcome", ["Bleeding controlled", "Referred", "Surgery", "Transfused"], repeats=True)
    f.act(
        "q_massage == False or q_oxytocics == False or q_txa == False or q_iv_fluids == False",
        issue("high", "PPH first response incomplete: massage, oxytocin, tranexamic acid and IV fluids"),
        priority("emergency"),
        say("PPH first response is incomplete. Give every step: uterine massage, oxytocin 20 IU infusion, tranexamic acid 1 g IV within 3 hours of birth, and IV fluids; refer to an FRU if bleeding continues."),
    )
    forms.append(f)

    f = _Form("mch-essential-newborn-care", "Essential newborn care", "Care in the first hour after birth.")
    f.yes("skin_to_skin", "Immediate skin-to-skin contact")
    f.yes("bf_1h", "Breastfeeding within 1 hour")
    f.yes("vitamin_k", "Vitamin K given").yes("eye_care", "Eye care")
    f.yes("cord_chlorhexidine", "Dry cord care")
    f.yes("birth_doses", "Birth doses given (BCG, OPV-0, Hep B)")
    f.num("temperature", "Baby's temperature", TEMP, CEL)
    f.yes("kmc_needed", "Small baby: kangaroo mother care started", required=True)
    forms.append(f)

    f = _Form("mch-pnc-mother", "Postnatal visit: mother", "Postnatal check of the mother (MoHFW PNC, HBNC).")
    f.choice("pnc_contact", "Visit", ["Day 1 (within 24 hours)", "Day 3", "Day 7", "Day 14", "Day 21", "Day 28", "Day 42 (6 weeks)"])
    f.choice("visit_by", "Visit by", ["ASHA (home visit)", "ANM", "Medical officer"])
    f.num("sbp", "Systolic BP", SBP, MMHG).num("dbp", "Diastolic BP", DBP, MMHG)
    f.num("temperature", "Temperature", TEMP, CEL).num("pulse", "Pulse", HR, PER_MIN)
    f.num("hb", "Haemoglobin", HB, GDL)
    f.choice("bleeding", "Vaginal bleeding (lochia)", ["Normal", "Heavy", "Foul-smelling"], required=True)
    f.choice("fundus", "Uterus", ["Well contracted", "Soft", "Tender"])
    f.choice("perineum", "Perineum or wound", ["Healing", "Infected", "Not applicable"])
    f.choice("breasts", "Breasts", ["Normal", "Engorged", "Cracked nipples", "Mastitis"])
    f.choice(
        "pnc_danger_signs",
        "Danger signs",
        ["Heavy bleeding", "Fever", "Foul discharge", "Severe headache", "Convulsions", "Breathlessness", "Calf pain", "None"],
        repeats=True,
        required=True,
    )
    f.text("plan", "Plan", long=True)
    f.act(
        'q_bleeding != "Normal" or "None" not in q_pnc_danger_signs',
        priority("urgent"),
        say("Postnatal danger sign. Assess now; heavy bleeding, fever, severe headache, fits or breathlessness need referral to the nearest FRU (call 108)."),
    )
    forms.append(f)

    f = _Form("mch-pnc-mental-health", "Postnatal mental health screen", "EPDS screen for postnatal depression and anxiety.")
    for i, item in enumerate(
        [
            "Able to laugh and see the funny side",
            "Looked forward with enjoyment",
            "Blamed myself unnecessarily",
            "Anxious or worried for no good reason",
            "Scared or panicky for no good reason",
            "Things have been getting on top of me",
            "So unhappy I have had difficulty sleeping",
            "Felt sad or miserable",
            "So unhappy I have been crying",
            "The thought of harming myself has occurred to me",
        ],
        start=1,
    ):
        f.choice(f"epds_{i}", item, ["0", "1", "2", "3"], required=i == 10)
    f.num("epds_total", "EPDS total score", EPDS, SCORE, integer=True, required=True)
    f.choice("referral", "Action", ["None needed", "Rescreen in 2 weeks", "Referred to mental health"])
    f.act(
        f'{v("epds_total")} >= 13 or q_epds_10 != "0"',
        issue("high", "Probable postnatal depression or thoughts of self-harm (EPDS)"), priority("urgent"),
        say("Probable postnatal depression, or thoughts of self-harm. Do not leave her alone if at risk; refer to the district mental health programme today, and share Tele MANAS (14416)."),
    )
    f.act(
        f'{v("epds_total")} >= 10 and {v("epds_total")} < 13 and q_epds_10 == "0"',
        issue("low", "Possible postnatal depression: EPDS 10 to 12, rescreen in 2 weeks"),
        say("Possible depression (EPDS 10 to 12). Offer support, share Tele MANAS (14416), and rescreen in 2 weeks."),
    )
    forms.append(f)

    f = _Form("mch-family-planning", "Family planning", "Postpartum family planning counselling.")
    f.yes("counselled", "Counselled on birth spacing")
    f.choice("method", "Method chosen", ["PPIUCD", "Condoms", "Oral pills", "Injectable (MPA)", "LAM", "Tubectomy", "Not yet decided"])
    f.date("method_date", "Date started")
    forms.append(f)

    f = _Form("mch-newborn-check", "Newborn check", "Postnatal check of the newborn, including PSBI danger signs.")
    f.choice("contact", "Visit", ["At birth", "Day 1 (within 24 hours)", "Day 3", "Day 7", "Day 14", "Day 21", "Day 28", "Day 42 (6 weeks)"])
    f.num("weight", "Weight", WEIGHT, KG).num("temperature", "Temperature", TEMP, CEL, required=True)
    f.num("rr", "Respiratory rate", RR, PER_MIN).num("hr", "Heart rate", HR, PER_MIN)
    f.num("spo2", "SpO2", SPO2, PCT)
    f.choice(
        "psbi_signs",
        "Danger signs (PSBI)",
        [
            "Not feeding well",
            "Convulsions",
            "Fast breathing (60 or more)",
            "Severe chest indrawing",
            "Temperature 37.5 °C or more",
            "Temperature under 35.5 °C",
            "Moves only when stimulated",
            "None",
        ],
        repeats=True,
        required=True,
    )
    f.choice("jaundice", "Jaundice", ["None", "Face only", "Trunk", "Palms and soles"], required=True)
    f.choice("cord", "Umbilical cord", ["Clean and dry", "Red or discharging"])
    f.choice("eyes", "Eyes", ["Normal", "Discharge"])
    f.choice("feeding", "Feeding", ["Exclusive breastfeeding", "Mixed feeding", "Not feeding well"])
    f.act(
        f'"None" not in q_psbi_signs or {v("temperature")} < 35.5 or {v("temperature")} >= 37.5',
        issue("high", "Newborn danger signs: possible serious bacterial infection (PSBI)"), priority("emergency"),
        say("Possible serious bacterial infection. Give the first dose of injection gentamicin and oral amoxicillin, and refer to the SNCU; keep the baby warm (KMC) and breastfeeding on the way (MoHFW PSBI guidelines)."),
    )
    f.act(
        f'{v("temperature")} >= 35.5 and {v("temperature")} < 36.5',
        say("Mild hypothermia. Skin-to-skin contact with the mother (KMC), cover the head, recheck the temperature in 1 hour."),
    )
    f.act(
        'q_jaundice == "Palms and soles"',
        issue("high", "Severe newborn jaundice: to the palms and soles"), priority("urgent"),
        say("Jaundice to the palms and soles: severe. Refer to the SNCU for bilirubin and phototherapy today."),
    )
    f.act(
        'q_jaundice == "Trunk"',
        say("Jaundice to the trunk. Check bilirubin (or transcutaneous), especially in a small or preterm baby, and review in 24 hours."),
    )
    forms.append(f)

    f = _Form("mch-breastfeeding-assessment", "Breastfeeding assessment", "Attachment, positioning and frequency.")
    f.choice("attachment", "Attachment", ["Good", "Poor"]).choice("positioning", "Positioning", ["Good", "Poor"])
    f.num("feeds_per_day", "Feeds in 24 hours", integer=True)
    f.yes("exclusive", "Exclusive breastfeeding")
    f.choice("bf_problems", "Problems", ["Sore nipples", "Engorgement", "Low supply", "Baby sleepy", "None"], repeats=True)
    forms.append(f)

    f = _Form("mch-kmc-log", "KMC session log", "Daily kangaroo mother care log.")
    f.date("kmc_date", "Date", required=True)
    f.num("kmc_hours", "Hours of skin-to-skin in 24 hours", required=True)
    f.choice("kmc_provider", "Provided by", ["Mother", "Father", "Grandmother", "Other family"], repeats=True)
    f.num("feeds", "Feeds in 24 hours", integer=True)
    f.num("weight", "Weight", WEIGHT, KG).num("temperature", "Temperature", TEMP, CEL)
    f.act("True", tag("small_baby"))
    f.act(
        "q_kmc_hours < 8",
        say("Less than 8 hours of KMC today. Aim for skin-to-skin for as many hours as possible, at least 8 to 10 hours a day, shared by the family (MoHFW KMC guidelines)."),
    )
    forms.append(f)

    f = _Form("mch-growth-measurements", "Growth measurements", "Weight, length or height, head circumference and MUAC.")
    f.num("weight", "Weight", WEIGHT, KG).num("length", "Length (lying, under 2 years)", LENGTH, CM)
    f.num("height", "Height (standing)", HEIGHT, CM).num("head", "Head circumference", HEAD, CM)
    f.num("muac", "MUAC (6 to 59 months)", MUAC, CM).num("temperature", "Temperature", TEMP, CEL)
    f.choice("oedema", "Bilateral pitting oedema", ["None", "+", "++", "+++"])
    forms.append(f)

    f = _Form("mch-development-screen", "Developmental screen (RBSK)", "RBSK developmental screen for age; delays go to the DEIC.")
    f.choice("age_band", "Age band", ["6 weeks", "3 months", "6 months", "9 months", "12 months", "18 months", "2 years", "3 years"])
    for domain, label in (("gross_motor", "Gross motor"), ("fine_motor", "Fine motor"), ("language", "Speech and language"), ("social", "Social"), ("vision_hearing", "Vision and hearing")):
        f.choice(domain, label, ["Achieved for age", "Not yet", "Concern"])
    f.text("milestones_seen", "Milestones seen", long=True)
    f.choice("dev_assessment", "Result", ["On track for age", "Recheck at next visit", "Refer to DEIC"], required=True)
    f.act(
        'q_dev_assessment == "Refer to DEIC"',
        issue("moderate", "Developmental delay suspected: refer to the DEIC"),
        say("Developmental delay suspected. Refer to the District Early Intervention Centre (DEIC) under RBSK for full assessment and early intervention."),
    )
    forms.append(f)

    f = _Form("mch-child-feeding", "Feeding and nutrition", "Infant and young child feeding.")
    f.choice("breastfeeding", "Breastfeeding", ["Exclusive", "Continuing with food", "Stopped"])
    f.num("complementary_age_months", "Complementary food started at (months)", integer=True)
    f.num("meals_per_day", "Meals per day", integer=True)
    f.num("food_groups", "Food groups yesterday (0 to 8)", integer=True)
    f.text("foods", "Foods given").text("advice", "Advice given", long=True)
    f.date("next_visit", "Next visit")
    forms.append(f)

    f = _Form("mch-imnci-assessment", "IMNCI assessment", "Integrated management of childhood illness: sick child 2 months to 5 years.")
    f.choice(
        "general_danger_signs",
        "General danger signs",
        ["Unable to drink or breastfeed", "Vomits everything", "Convulsions", "Lethargic or unconscious", "None"],
        repeats=True,
        required=True,
    )
    f.num("cough_days", "Cough or difficult breathing (days)", integer=True)
    f.yes("chest_indrawing", "Chest indrawing").num("rr", "Respiratory rate", RR, PER_MIN)
    f.num("diarrhoea_days", "Diarrhoea (days)", integer=True).yes("blood_in_stool", "Blood in stool")
    f.choice("dehydration", "Dehydration", ["None", "Some", "Severe"])
    f.num("fever_days", "Fever (days)", integer=True).num("temperature", "Temperature", TEMP, CEL)
    f.choice("malaria_test", "Malaria test", ["Not done", "Negative", "Positive"])
    f.yes("ear_problem", "Ear problem").yes("oedema", "Oedema of both feet")
    f.choice(
        "classification",
        "Classification",
        ["Pneumonia", "Severe pneumonia or very severe disease", "Diarrhoea with dehydration", "Dysentery", "Fever: malaria", "Severe acute malnutrition", "No pneumonia: cough or cold"],
        repeats=True,
    )
    f.text("treatment", "Treatment and advice", long=True)
    f.act(
        '"None" not in q_general_danger_signs',
        priority("emergency"),
        say("General danger sign (IMNCI): give pre-referral treatment and refer urgently."),
    )
    forms.append(f)

    f = _Form("mch-wasting-assessment", "Wasting and nutritional oedema", "SAM and MAM assessment with the appetite test (MoWCD and MoHFW CMAM protocol, 2023).")
    f.choice("oedema", "Bilateral pitting oedema", ["None", "+", "++", "+++"], required=True)
    f.num("muac", "MUAC", MUAC, CM, required=True).num("weight", "Weight", WEIGHT, KG).num("length", "Length or height", LENGTH, CM)
    f.num("wfl_z", "Weight-for-length z-score")
    f.choice("appetite_test", "Appetite test", ["Pass", "Fail", "Not done"])
    f.yes("medical_complications", "Medical complications")
    f.choice("wasting_class", "Classification", ["Severe wasting with complications", "Severe wasting, uncomplicated", "Moderate wasting", "At-risk infant under 6 months", "Not wasted"])
    f.choice("wasting_plan", "Plan", ["Community management at the Anganwadi (CMAM)", "Refer to NRC", "Take-home ration and follow-up", "Counselling and follow-up"])
    f.act(
        f'q_oedema != "None" or {v("muac")} < 11.5',
        issue("high", "Severe acute malnutrition: MUAC under 11.5 cm or oedema"), priority("urgent"),
        say("Severe acute malnutrition. Do the appetite test and check for complications: refer to the NRC if either fails or oedema is present; otherwise enrol in community management at the Anganwadi with the ANM (CMAM 2023)."),
    )
    f.act(
        f'q_oedema == "None" and {v("muac")} >= 11.5 and {v("muac")} < 12.5',
        issue("moderate", "Moderate acute malnutrition: MUAC 11.5 to 12.5 cm"),
        say("Moderate acute malnutrition. Give the Anganwadi take-home ration, counsel on feeding, and review every 2 weeks (CMAM 2023)."),
    )
    forms.append(f)

    f = _Form("mch-otp-followup", "CMAM follow-up", "Weekly follow-up in community management of SAM.")
    f.num("otp_week", "Week in programme", integer=True)
    f.num("weight", "Weight", WEIGHT, KG).num("muac", "MUAC", MUAC, CM)
    f.num("rutf_sachets", "Therapeutic food packets given", integer=True)
    f.choice("otp_outcome", "Status", ["Continuing", "Recovered", "Defaulted", "Referred", "Died"])
    forms.append(f)

    f = _Form(
        "mch-family-link",
        "Mother and baby link",
        "Links a mother's and a baby's records. Filled on both records by the mother-baby card.",
        subject="patient",
    )
    f.group("family", "Linked record", "care_mch_fe.family_link")
    f.choice("relation", "This patient is the", ["Mother", "Child"], required=True)
    f.text("patient_id", "Linked patient record")
    f.text("patient_name", "Linked patient's name")
    f.yes("active", "Link is active", required=True)
    f.end_group()
    forms.append(f)

    return forms


MCH_FORMS = _forms()
MCH_FORM_SLUGS = [f.slug for f in MCH_FORMS]


def question_ids(slug):
    """link_id -> question id for one form."""
    form = next(f for f in MCH_FORMS if f.slug == slug)
    return {q["link_id"]: q["id"] for q in form.questions}
