"""The MCH demo: five families across the continuum of care, all fictional.

Run it in CARE's Django shell, after setup/install.py has installed the forms:

    MCH_SETUP_DIR=/path/to/care_mch_fe/setup MCH_FACILITY="<facility id or name>" \
        python manage.py shell -c "exec(open('/path/to/care_mch_fe/setup/demo_seed.py').read())"

Set MCH_RESET=1 to remove the demo patients first, or MCH_REMOVE=1 to only
remove them. Every form goes through CARE's own submit API as the demo
clinicians, so validation and the forms' risk actions (tags, priority) run as
they would at the bedside. It needs the shell for one thing only: CARE stamps
a submitted form and its observations with the current time, so the script
moves each one back to the date it belongs to in the story.

Needs the default CARE demo users care-doctor and care-nurse (load_fixtures);
falls back to the first superuser.

Dates are written as they fall when the demo is "today" = 21 Dec 2026 and are
shifted by the same number of days to the day the loader runs, so ages and
gestations stay right.

| Who | Stage shown | Encounter today |
| --- | --- | --- |
| Fathima Rahman | ANC, 34 weeks, rising BP, anaemia | ANC contact 5, in progress |
| Reshma Thomas | Labour, 6 hours of Labour Care Guide, FHR alert | Labour, in progress |
| Divya Krishnan and Ananya | Past pregnancy, PPH caught by the drape; postnatal; well baby to 6 months (the explainer video) | Ananya's well-baby visit |
| Lakshmi Nair and her preterm baby | Day 4 after a 34-week birth; KMC, jaundice; EPDS 11 | Postnatal (mother), newborn KMC |
| Sreeja Menon and Aarav | Child faltering to moderate wasting at 10 months | Aarav's visit |
"""

import os
import sys
import zlib
from datetime import date, datetime, time, timedelta
from zoneinfo import ZoneInfo

from care.emr.models.encounter import Encounter
from care.emr.models.observation import Observation
from care.emr.models.patient import Patient
from care.emr.models.questionnaire import Questionnaire, QuestionnaireResponse
from django.conf import settings
from django.contrib.auth import get_user_model
from rest_framework.test import APIClient

from care.facility.models import Facility

_here = os.environ.get("MCH_SETUP_DIR") or os.path.dirname(os.path.abspath(globals().get("__file__", "setup/x")))
sys.path.insert(0, _here)
from mch_forms import MCH_FORMS  # noqa: E402


class CareApiError(RuntimeError):
    pass


ANCHOR = date(2026, 12, 21)
TZ = ZoneInfo(getattr(settings, "TIME_ZONE", "Asia/Kolkata") or "Asia/Kolkata")
DEMO_PHONE_PREFIX = "+9199990"  # every demo patient's phone starts with this
FORMS = {f.slug: f for f in MCH_FORMS}


def _questions(form):
    """link_id -> question, for every answerable question, with group children
    reachable by their own name too (``fhr`` for ``lcg__fhr``)."""
    out = {}

    def walk(questions):
        for q in questions:
            if q["type"] == "group":
                walk(q.get("questions", []))
                continue
            out[q["link_id"]] = q
            if "__" in q["link_id"]:
                out.setdefault(q["link_id"].split("__", 1)[1], q)

    walk(form.questions)
    return out


class Story:
    def __init__(self, facility, today=None, log=print):
        self.facility = facility
        self.today = today or datetime.now(TZ).date()
        self.shift = self.today - ANCHOR
        self.log = log
        self.geo = str(facility.geo_organization.external_id)
        self.org = str(facility.default_internal_organization.external_id)
        users = get_user_model().objects
        self.admin = users.filter(is_superuser=True, is_active=True).order_by("id").first()
        if not self.admin:
            raise CareApiError("No active superuser found")
        self.doctor = users.filter(username="care-doctor").first() or self.admin
        self.nurse = users.filter(username="care-nurse").first() or self.admin
        self.client = APIClient()
        self._phone = 0
        # Put encounters under the clinicians' own teams, so they can record on them.
        from care.emr.models.organization import FacilityOrganizationUser

        team_orgs = FacilityOrganizationUser.objects.filter(
            user__in=[self.doctor, self.nurse], organization__facility=facility
        ).values_list("organization__external_id", flat=True)
        self.orgs = sorted({self.org, *(str(o) for o in team_orgs)})

    # ---- time -------------------------------------------------------------
    def d(self, y, m, dd):
        """A story date, shifted to today's run."""
        return date(y, m, dd) + self.shift

    def at(self, day, hh=10, mm=0):
        return datetime.combine(day, time(hh, mm), TZ)

    def ago(self, days=0, hours=0):
        return datetime.now(TZ) - timedelta(days=days, hours=hours)

    # ---- api --------------------------------------------------------------
    def call(self, method, url, data=None, user=None):
        self.client.force_authenticate(user=user or self.admin)
        response = getattr(self.client, method)(url, data or {}, format="json")
        if response.status_code not in (200, 201, 204):
            raise CareApiError(f"{method.upper()} {url} failed ({response.status_code}): {getattr(response, 'data', '')}")
        return getattr(response, "data", None)

    def patient(self, name, gender, dob, blood_group="O+", address="Kadavanthra, Kochi"):
        existing = Patient.objects.filter(name=name, date_of_birth=dob, deleted=False).first()
        if existing:
            return existing, False
        self._phone += 1
        data = self.call(
            "post",
            "/api/v1/patient/",
            {
                "name": name,
                "gender": gender,
                "date_of_birth": dob.isoformat(),
                "phone_number": f"{DEMO_PHONE_PREFIX}{zlib.crc32(name.encode()) % 100000:05d}",
                "geo_organization": self.geo,
                "address": address,
                "pincode": 682020,
                "blood_group": blood_group.replace("+", "_positive").replace("-", "_negative") if blood_group else None,
            },
        )
        return Patient.objects.get(external_id=data["id"]), True

    def encounter(self, patient, start, end=None, status="completed", cls="amb"):
        """An encounter recorded as in progress (CARE accepts forms only on open ones), closed when the story ends."""
        target = status
        status = "in_progress"
        data = self.call(
            "post",
            "/api/v1/encounter/",
            {
                "patient": str(patient.external_id),
                "facility": str(self.facility.external_id),
                "organizations": self.orgs,
                "status": status,
                "encounter_class": cls,
                "priority": "routine",
                "period": {"start": start.isoformat(), **({"end": end.isoformat()} if end else {})},
            },
        )
        enc = Encounter.objects.get(external_id=data["id"])
        Encounter.objects.filter(id=enc.id).update(created_date=start)
        if target != "in_progress":
            end = end or start + timedelta(minutes=30)
            history = {"history": [{"status": "in_progress", "moved_at": start.isoformat()},
                                   {"status": target, "moved_at": end.isoformat()}]}
            Encounter.objects.filter(id=enc.id).update(
                status=target, period={"start": start.isoformat(), "end": end.isoformat()}, status_history=history
            )
            enc.refresh_from_db()
        return enc

    def submit(self, slug, patient, encounter, when, user=None, **answers):
        form = FORMS[slug]
        questions = _questions(form)
        results = []
        for link_id, value in answers.items():
            if value is None:
                continue
            q = questions[link_id]
            values = value if isinstance(value, list) else [value]
            out = []
            for v in values:
                if isinstance(v, bool):
                    v = "true" if v else "false"
                elif isinstance(v, datetime):
                    v = v.isoformat()
                elif isinstance(v, date):
                    v = v.isoformat()
                # As CARE's form sends it: no unit (the observation takes the question's).
                out.append({"value": str(v)})
            results.append({"question_id": q["id"], "values": out})
        questionnaire = Questionnaire.objects.get(slug__iexact=slug, latest_revision__isnull=True)
        body = {"resource_id": str(patient.external_id), "patient": str(patient.external_id), "results": results}
        if form.subject == "encounter":
            body["encounter"] = str(encounter.external_id)
        closed_status = None
        if encounter is not None:
            encounter.refresh_from_db(fields=["status"])
            if encounter.status != "in_progress":
                closed_status = encounter.status
                Encounter.objects.filter(id=encounter.id).update(status="in_progress")
        try:
            self.call("post", f"/api/v1/questionnaire/{questionnaire.external_id}/submit/", body, user or self.nurse)
        finally:
            if closed_status:
                Encounter.objects.filter(id=encounter.id).update(status=closed_status)
        response = QuestionnaireResponse.objects.filter(patient=patient, questionnaire=questionnaire).order_by("-id").first()
        QuestionnaireResponse.objects.filter(id=response.id).update(created_date=when, modified_date=when)
        Observation.objects.filter(questionnaire_response=response).update(
            effective_datetime=when, created_date=when, modified_date=when
        )
        return response

    def link(self, mother, child, when=None):
        """The mother-baby link: a family-link form on each record, naming the other."""
        when = when or self.at(child.date_of_birth or self.today, 9)
        # Patient forms need an open encounter for access, so call this once both have one.
        self.submit("mch-family-link", mother, None, when, user=self.doctor, relation="Mother",
                    patient_id=str(child.external_id), patient_name=child.name, active=True)
        self.submit("mch-family-link", child, None, when, user=self.doctor, relation="Child",
                    patient_id=str(mother.external_id), patient_name=mother.name, active=True)

    def untag(self, patient, *displays):
        """Take tags off, as the team would once a risk has passed (the story's past pregnancies)."""
        from care.emr.models.tag_config import TagConfig

        drop = set(TagConfig.objects.filter(display__in=displays).values_list("id", flat=True))
        patient.refresh_from_db(fields=["facility_tags"])
        patient.facility_tags = {k: [t for t in v if t not in drop] for k, v in (patient.facility_tags or {}).items()}
        Patient.objects.filter(id=patient.id).update(facility_tags=patient.facility_tags)

    # ---- families ---------------------------------------------------------
    def run(self):
        # No outer transaction: CARE releases its creation locks on commit.
        self.fathima()
        self.reshma()
        self.divya_and_ananya()
        self.lakshmi_and_baby()
        self.sreeja_and_aarav()

    def anc_contact(self, mother, day, n, ga, sbp, dbp, weight, hb, fundal, fhr, status="completed", **more):
        start = self.at(day, 10)
        dipsi = more.pop("dipsi_2h", None)
        enc = self.encounter(mother, start, None if status != "completed" else start + timedelta(minutes=40), status)
        self.submit(
            "mch-anc-contact",
            mother,
            enc,
            start + timedelta(minutes=20),
            contact_number=n,
            ga_weeks=ga,
            sbp=sbp,
            dbp=dbp,
            weight=weight,
            fundal_height=fundal,
            fhr=fhr,
            **more,
        )
        if hb is not None:
            self.submit("mch-anc-labs", mother, enc, start + timedelta(minutes=25), hb=hb)
        if dipsi is not None:
            self.submit("mch-gdm-dipsi", mother, enc, start + timedelta(minutes=30), dipsi_2h=dipsi,
                        dipsi_visit="First ANC visit" if n == 1 else "24 to 28 weeks")
        return enc

    def fathima(self):
        """ANC today at 34 weeks: BP has climbed over four contacts, now 146/94 with proteinuria and headache."""
        mother, new = self.patient("Fathima Rahman", "female", self.d(2002, 3, 8), "B+", "Mattancherry, Kochi")
        if not new:
            return self.log("Fathima Rahman exists; skipped")
        lmp = self.today - timedelta(weeks=34)
        first = lmp + timedelta(weeks=12)
        enc = self.anc_contact(mother, first, 1, 12, 118, 76, 48.5, 10.4, None, None, muac=22.5, urine_protein="Nil",
                               fetal_movements="Not yet felt", danger_signs="None", dipsi_2h=112,
                               plan="Booked. IFA, calcium from 14 weeks. Td 1. DIPSI normal.")
        when = self.at(first, 10, 5)
        self.submit("mch-anc-registration", mother, enc, when, lmp=lmp, edd=lmp + timedelta(days=280),
                    dating_method="Both", gravida=1, parity=0, abortions=0, living_children=0, booking_height=151,
                    blood_group="B+", husband_name="Rahman K", asha_name="Sabitha (ASHA)", rch_id="RCH-32-0417-2208")
        self.submit("mch-obstetric-history", mother, enc, when, prev_csection=False, prev_pph=False,
                    prev_preeclampsia=False, prev_stillbirth=False, prev_preterm=False, prev_lbw=False)
        self.submit("mch-anc-hrp-screen", mother, enc, when, hrp_factors="Low MUAC (under 23 cm)",
                    pe_high_risk="None", pe_moderate_risk="First pregnancy", aspirin_started=False,
                    calcium_started=True, gdm_screen_done=False)
        self.submit("mch-anc-counselling", mother, enc, when, topics=["Nutrition", "Danger signs"], ifa_mms="IFA 1 a day (180 days)",
                    ifa_adherence="Good", td_doses=1)
        e = self.anc_contact(mother, lmp + timedelta(weeks=20), 2, 20, 124, 80, 51.0, 9.8, 20, 148, urine_protein="Nil",
                             fetal_movements="Normal", danger_signs="None", pmsma=True, plan="Moderate anaemia (Hb 9.8): IFA twice daily, albendazole.")
        self.submit("mch-anc-counselling", mother, e, self.at(lmp + timedelta(weeks=20), 10, 30), ifa_mms="IFA 2 a day (treatment)",
                    calcium_given=True,
                    ifa_adherence="Partial", deworming=True, td_doses=2)
        self.anc_contact(mother, lmp + timedelta(weeks=26), 3, 26, 132, 84, 53.5, 9.6, 25, 146, urine_protein="Nil",
                         fetal_movements="Normal", danger_signs="None", pmsma=True, dipsi_2h=128, plan="BP rising. DIPSI normal. Review in 4 weeks.")
        self.anc_contact(mother, lmp + timedelta(weeks=30), 4, 30, 138, 88, 55.8, 9.5, 29, 144, urine_protein="Trace",
                         fetal_movements="Normal", danger_signs="None", pmsma=True, plan="BP borderline. Review in 2 weeks; return if headache.")
        self.anc_contact(mother, self.today, 5, 34, 146, 94, 58.4, 9.4, 33, 142, status="in_progress",
                         urine_protein="1+", fetal_movements="Normal", danger_signs="Severe headache", muac=22.8,
                         next_visit=self.today + timedelta(days=7))
        self.log("Fathima Rahman: 5 ANC contacts, today in progress")

    def reshma(self):
        """In labour now: six hourly partograph entries; progress slows past the alert line and the fetal heart climbs to 168."""
        mother, new = self.patient("Reshma Thomas", "female", self.d(1999, 7, 14), "A+", "Edappally, Kochi")
        if not new:
            return self.log("Reshma Thomas exists; skipped")
        lmp = self.today - timedelta(weeks=39, days=3)
        for n, wk in enumerate((10, 20, 26, 30, 34, 36, 38), start=1):
            self.anc_contact(mother, lmp + timedelta(weeks=wk), n, wk, 112 + n, 72 + n // 2, 54 + n * 1.2, 11.2, wk - 1 if wk > 16 else None,
                             None if wk < 12 else 140, urine_protein="Nil", danger_signs="None")
        admitted = self.ago(hours=6)
        enc = self.encounter(mother, admitted, None, "in_progress", "imp")
        self.submit("mch-anc-registration", mother, enc, admitted, lmp=lmp, edd=lmp + timedelta(days=280), gravida=2,
                    parity=1, living_children=1, blood_group="A+")
        self.submit("mch-labour-supportive-care", mother, enc, admitted, companion=True, mobility=True, fluids=True,
                    pain_relief=["Massage", "Breathing"], privacy=True)
        rows = [  # hours ago, cervix, fhr, contractions, pulse, sbp, dbp, temp, descent, assessment
            (6, 4, 136, 3, 84, 118, 76, 36.8, "4/5", "Normal progress"),
            (5, 5, 138, 3, 86, 120, 78, 36.8, "4/5", "Normal progress"),
            (4, 6, 140, 4, 88, 118, 76, 36.9, "3/5", "Normal progress"),
            (3, 7, 144, 4, 88, 122, 80, 37.0, "3/5", "Normal progress"),
            (2, 8, 152, 4, 92, 124, 80, 37.1, "2/5", "Normal progress"),
            (1, 8, 168, 5, 96, 126, 82, 37.4, "2/5", "Crossed alert line"),
        ]
        for hrs, cx, fhr, ctx, pulse, sbp, dbp, temp, descent, assess in rows:
            when = self.ago(hours=hrs)
            self.submit("mch-labour-care-guide", mother, enc, when, user=self.nurse, lcg_time=when, companion=True,
                        pain_relief=hrs <= 3, oral_fluid=True, posture="Upright / mobile", fhr=fhr,
                        fhr_deceleration="None" if fhr < 160 else "Late", amniotic_fluid="Clear", fetal_position="Occiput anterior",
                        caput="0", moulding="0", pulse=pulse, sbp=sbp, dbp=dbp, temperature=temp, urine_protein="Nil",
                        contractions_10min=ctx, contraction_duration=40 + ctx * 3, cervix_cm=cx, descent=descent,
                        assessment=assess, plan="Left lateral, oxygen, IV fluids, stop oxytocin; recheck FHR in 15 min; obstetrician informed" if fhr > 160 else "Continue")
        self.log("Reshma Thomas: in labour, 6 partograph entries")

    def divya_and_ananya(self):
        """The explainer-video family. Divya's 2026 pregnancy, PPH caught at 520 ml, and Ananya to 6 months."""
        mother, new = self.patient("Divya Krishnan", "female", self.d(1997, 4, 12), "A+")
        if not new:
            return self.log("Divya Krishnan exists; skipped")
        lmp = self.d(2025, 8, 30)
        visits = [(10, 112, 70, 52.0, 11.6, None, None), (20, 110, 72, 54.2, 10.2, 20, 150), (26, 114, 72, 56.0, 10.6, 26, 146),
                  (30, 116, 74, 57.6, 10.9, 30, 144), (34, 118, 76, 59.2, 11.0, 33, 142), (36, 116, 76, 60.1, 11.2, 35, 140),
                  (38, 118, 76, 61.0, 11.4, 37, 138)]
        first = None
        for n, (wk, sbp, dbp, w, hb, fundal, fhr) in enumerate(visits, start=1):
            enc = self.anc_contact(mother, lmp + timedelta(weeks=wk), n, wk, sbp, dbp, w, hb, fundal, fhr,
                                   urine_protein="Nil", danger_signs="None", fetal_movements="Normal" if wk > 18 else "Not yet felt")
            first = first or enc
        when = self.at(lmp + timedelta(weeks=10), 10, 5)
        self.submit("mch-anc-registration", mother, first, when, lmp=lmp, edd=lmp + timedelta(days=280), gravida=2,
                    parity=1, abortions=0, living_children=1, booking_height=156, blood_group="A+",
                    husband_name="Krishnan R", asha_name="Mini (ASHA)", rch_id="RCH-32-0417-1176")
        self.submit("mch-obstetric-history", mother, first, when, prev_csection=True, prev_pph=False,
                    prev_preeclampsia=False, birth_interval_months=38, history_notes="First baby by caesarean for breech (2022).")
        self.submit("mch-anc-hrp-screen", mother, first, when, hrp_factors="Previous caesarean section",
                    pe_high_risk="None", pe_moderate_risk="None", aspirin_started=False, calcium_started=True,
                    gdm_screen_done=True)
        self.submit("mch-birth-plan", mother, first, self.at(lmp + timedelta(weeks=30), 11), planned_facility="OHC General Hospital (VBAC with CEmONC)",
                    transport="Private vehicle", companion="Husband", blood_donor=True, funds=True, distance_km=6)
        # Birth: 28 May 2026, vaginal birth after caesarean, PPH 520 ml caught by the drape
        born = self.at(self.d(2026, 5, 28), 8, 10)
        labour = self.encounter(mother, born - timedelta(hours=9), born + timedelta(days=2), "completed", "imp")
        for hrs, cx, fhr in ((7, 4, 138), (5, 6, 140), (3, 8, 142), (1, 10, 144)):
            t = born - timedelta(hours=hrs)
            self.submit("mch-labour-care-guide", mother, labour, t, lcg_time=t, companion=True, fhr=fhr, cervix_cm=cx,
                        contractions_10min=4, pulse=88, sbp=118, dbp=76, temperature=36.9, amniotic_fluid="Clear",
                        fhr_deceleration="None", assessment="Normal progress")
        self.submit("mch-birth-record", mother, labour, born + timedelta(minutes=20), user=self.doctor, birth_datetime=born,
                    mode="Spontaneous vaginal", uterotonic="Oxytocin 10 IU IM", cord_clamping="Delayed (1 to 3 minutes)",
                    outcome="Live birth", baby_sex="Female", birth_weight=2.9, ga_at_birth=38, apgar_1=8, apgar_5=9,
                    resuscitation=False, blood_loss_ml=520)
        self.submit("mch-pph-emotive", mother, labour, born + timedelta(minutes=25), user=self.doctor,
                    detected_at=born + timedelta(minutes=12), drape_ml=520, massage=True, oxytocics=True, txa=True,
                    iv_fluids=True, examination=True, escalation=False, total_blood_loss_ml=560, pph_outcome="Bleeding controlled")
        self.submit("mch-essential-newborn-care", mother, labour, born + timedelta(minutes=50), skin_to_skin=True, bf_1h=True,
                    vitamin_k=True, eye_care=True, birth_doses=True, temperature=36.8, kmc_needed=False)
        baby, _ = self.patient("Ananya Krishnan", "female", self.d(2026, 5, 28), "A+")
        # Postnatal contacts for Divya
        for when, contact, sbp, dbp, hb in ((born + timedelta(hours=20), "Day 1 (within 24 hours)", 112, 72, 9.8),
                                            (born + timedelta(days=2, hours=4), "Day 3", 116, 74, 10.0)):
            self.submit("mch-pnc-mother", mother, labour, when, pnc_contact=contact, visit_by="Medical officer", sbp=sbp, dbp=dbp, temperature=36.9,
                        pulse=84, hb=hb, bleeding="Normal", fundus="Well contracted", perineum="Healing", breasts="Normal",
                        pnc_danger_signs="None", plan="IFA continued 3 months.")
        day10 = self.at(self.d(2026, 6, 7), 11)
        e = self.encounter(mother, day10, day10 + timedelta(minutes=30))
        self.submit("mch-pnc-mother", mother, e, day10, pnc_contact="Day 7", visit_by="ANM", sbp=118, dbp=76, temperature=36.7,
                    hb=10.6, bleeding="Normal", fundus="Well contracted", perineum="Healing", breasts="Normal", pnc_danger_signs="None")
        self.submit("mch-pnc-mental-health", mother, e, day10, **{f"epds_{i}": v for i, v in enumerate("1002010000", start=1)}, epds_total=6, referral="None needed")
        # HBNC home visits by the ASHA on days 14, 21 and 28
        for day in (14, 21, 28):
            t = self.at(self.d(2026, 5, 28) + timedelta(days=day), 15)
            e = self.encounter(mother, t, t + timedelta(minutes=20), cls="hh")
            self.submit("mch-pnc-mother", mother, e, t, pnc_contact=f"Day {day}", visit_by="ASHA (home visit)",
                        temperature=36.8, bleeding="Normal", breasts="Normal", pnc_danger_signs="None",
                        plan="Breastfeeding well; IFA and calcium continued.")
        wk6 = self.at(self.d(2026, 7, 9), 10)
        e = self.encounter(mother, wk6, wk6 + timedelta(minutes=30))
        self.submit("mch-pnc-mother", mother, e, wk6, pnc_contact="Day 42 (6 weeks)", visit_by="Medical officer", sbp=118, dbp=76, hb=11.4, bleeding="Normal",
                    fundus="Well contracted", perineum="Healing", breasts="Normal", pnc_danger_signs="None",
                    plan="Uterus involuted, perineum healed; Copper-T inserted")
        self.submit("mch-family-planning", mother, e, wk6, counselled=True, method="PPIUCD", method_date=self.d(2026, 7, 9))
        # Ananya: birth, newborn checks, then well-baby visits to today
        nb = self.encounter(baby, born, born + timedelta(days=2), "completed", "imp")
        self.submit("mch-newborn-check", baby, nb, born + timedelta(hours=1), contact="At birth", weight=2.9, temperature=36.8,
                    rr=46, hr=140, spo2=97, psbi_signs="None", jaundice="None", cord="Clean and dry", eyes="Normal",
                    feeding="Exclusive breastfeeding")
        self.submit("mch-growth-measurements", baby, nb, born + timedelta(hours=1), weight=2.9, length=48.0, head=33.4)
        growth = [  # date, weight, length, head, muac
            ((2026, 7, 9), 4.50, 54.0, 37.0, None), ((2026, 8, 6), 5.30, 57.0, 38.8, None),
            ((2026, 9, 3), 5.90, 59.8, 40.0, None), ((2026, 10, 8), 6.55, 62.5, 41.2, None),
            ((2026, 11, 28), 7.10, 65.5, 42.4, 13.6),
        ]
        for ymd, w, length, head, muac in growth:
            t = self.at(self.d(*ymd), 10, 30)
            e = self.encounter(baby, t, t + timedelta(minutes=30))
            self.submit("mch-growth-measurements", baby, e, t, weight=w, length=length, head=head, muac=muac)
            self.submit("mch-child-feeding", baby, e, t, breastfeeding="Exclusive", advice="Continue exclusive breastfeeding.")
        t = self.at(self.today, 9, 45)
        e = self.encounter(baby, t, None, "in_progress")
        self.submit("mch-growth-measurements", baby, e, t, weight=7.40, length=66.8, head=42.9, muac=13.9, oedema="None")
        self.submit("mch-child-feeding", baby, e, t + timedelta(minutes=5), breastfeeding="Continuing with food",
                    complementary_age_months=6, meals_per_day=2, food_groups=4,
                    foods="Ragi porridge, mashed banana, dal with rice (started 6 mo)",
                    advice="Add iron-rich foods and egg yolk; no added salt or sugar; continue vitamin D",
                    next_visit=self.today + timedelta(days=69))
        self.submit("mch-development-screen", baby, e, t + timedelta(minutes=10), age_band="6 months",
                    gross_motor="Achieved for age", fine_motor="Achieved for age", language="Achieved for age",
                    social="Achieved for age", vision_hearing="Achieved for age", milestones_seen="Sits with support, rolls both ways; transfers objects; babbles ba-ba; recognises mother",
                    dev_assessment="On track for age")
        # Divya came with Ananya today: an open visit of her own, so the team can see her record too.
        self.encounter(mother, self.at(self.today, 9, 40), None, "in_progress")
        self.link(mother, baby, born + timedelta(hours=1))
        self.untag(mother, "High-risk pregnancy", "Anaemia in pregnancy", "Postpartum haemorrhage")
        self.log("Divya Krishnan and Ananya: pregnancy, PPH, postnatal, 7 growth visits")

    def lakshmi_and_baby(self):
        """Day 4 after a 34-week birth. Baby 1.85 kg on KMC, jaundice on day 3. Lakshmi's EPDS is 11."""
        mother, new = self.patient("Lakshmi Nair", "female", self.d(1995, 11, 2), "O+", "Vyttila, Kochi")
        if not new:
            return self.log("Lakshmi Nair exists; skipped")
        born = self.ago(days=4) .replace(hour=3, minute=40)
        lmp = born.date() - timedelta(weeks=34)
        for n, wk in enumerate((11, 19, 26, 30), start=1):
            self.anc_contact(mother, lmp + timedelta(weeks=wk), n, wk, 114, 74, 50 + n, 10.9, wk - 1 if wk > 16 else None,
                             None if wk < 12 else 146, urine_protein="Nil", danger_signs="None")
        stay = self.encounter(mother, born - timedelta(hours=7), None, "in_progress", "imp")
        self.submit("mch-anc-registration", mother, stay, born - timedelta(hours=7), lmp=lmp, edd=lmp + timedelta(days=280),
                    gravida=1, parity=0, blood_group="O+")
        self.submit("mch-birth-record", mother, stay, born + timedelta(minutes=30), user=self.doctor, birth_datetime=born,
                    mode="Spontaneous vaginal", uterotonic="Oxytocin 10 IU IM", cord_clamping="Delayed (1 to 3 minutes)",
                    outcome="Live birth", baby_sex="Female", birth_weight=1.85, ga_at_birth=34, apgar_1=7, apgar_5=8,
                    resuscitation=False, blood_loss_ml=300)
        self.submit("mch-essential-newborn-care", mother, stay, born + timedelta(minutes=40), skin_to_skin=True, bf_1h=True,
                    vitamin_k=True, eye_care=True, birth_doses=True, temperature=36.4, kmc_needed=True)
        for hrs, contact, sbp, dbp in ((18, "Day 1 (within 24 hours)", 116, 74), (60, "Day 3", 118, 76)):
            self.submit("mch-pnc-mother", mother, stay, born + timedelta(hours=hrs), pnc_contact=contact,
                        visit_by="Medical officer", sbp=sbp, dbp=dbp,
                        temperature=36.8, pulse=82, hb=10.8, bleeding="Normal", fundus="Well contracted", perineum="Healing",
                        breasts="Engorged" if hrs > 24 else "Normal", pnc_danger_signs="None")
        self.submit("mch-pnc-mental-health", mother, stay, self.ago(hours=2),
                    **{f"epds_{i}": v for i, v in enumerate("1121211110", start=1)}, epds_total=11, referral="Rescreen in 2 weeks")
        baby, _ = self.patient("Baby of Lakshmi Nair", "female", born.date(), "O+", "Vyttila, Kochi")
        kmc = self.encounter(baby, born, None, "in_progress", "imp")
        self.link(mother, baby, born + timedelta(hours=1))
        self.submit("mch-newborn-check", baby, kmc, born + timedelta(hours=1), contact="At birth", weight=1.85, temperature=36.4,
                    rr=52, hr=150, spo2=95, psbi_signs="None", jaundice="None", feeding="Exclusive breastfeeding")
        self.submit("mch-growth-measurements", baby, kmc, born + timedelta(hours=1), weight=1.85, length=43.0, head=30.5)
        for day, hours, weight, temp in ((1, 10, 1.80, 36.5), (2, 14, 1.77, 36.6), (3, 17, 1.76, 36.3), (4, 19, 1.79, 36.7)):
            t = (born + timedelta(days=day)).replace(hour=8, minute=0)
            if t > self.ago():
                t = self.ago(hours=1)
            self.submit("mch-kmc-log", baby, kmc, t, kmc_date=t.date(), kmc_hours=hours, kmc_provider=["Mother", "Father"] if day > 2 else "Mother",
                        feeds=10, weight=weight, temperature=temp)
        t3 = born + timedelta(days=3)
        self.submit("mch-newborn-check", baby, kmc, t3, contact="Day 3", weight=1.76, temperature=36.3, rr=56, hr=148, spo2=96,
                    psbi_signs="None", jaundice="Trunk", cord="Clean and dry", eyes="Normal", feeding="Exclusive breastfeeding")
        self.submit("mch-breastfeeding-assessment", baby, kmc, t3, attachment="Good", positioning="Poor", feeds_per_day=10,
                    exclusive=True, bf_problems="Baby sleepy")
        self.untag(mother, "Anaemia in pregnancy")
        self.log("Lakshmi Nair and baby: day 4, KMC, jaundice, EPDS 11")

    def sreeja_and_aarav(self):
        """Aarav, 10 months: weight flat since 5 months, now below P3; MUAC 11.8 cm (moderate wasting)."""
        mother, new = self.patient("Sreeja Menon", "female", self.d(1998, 1, 19), "B+", "Palluruthy, Kochi")
        if not new:
            return self.log("Sreeja Menon exists; skipped")
        dob = self.d(2026, 2, 7)
        child, _ = self.patient("Aarav Menon", "male", dob, "B+", "Palluruthy, Kochi")
        born = self.at(dob, 6, 30)
        nb = self.encounter(child, born, born + timedelta(days=1), "completed", "imp")
        self.submit("mch-growth-measurements", child, nb, born + timedelta(hours=1), weight=3.10, length=49.2, head=34.5)
        series = [(30, 4.3, 53.6, 37.4, None), (61, 5.4, 57.4, 39.2, None), (92, 6.1, 60.4, 40.6, None),
                  (122, 6.6, 62.8, 41.7, None), (153, 6.75, 64.8, 42.5, None), (183, 6.85, 66.4, 43.1, 13.0),
                  (240, 6.80, 69.2, 44.0, 12.6), (270, 6.80, 70.3, 44.4, 12.3)]
        for days, w, length, head, muac in series:
            t = self.at(dob + timedelta(days=days), 11, 10)
            e = self.encounter(child, t, t + timedelta(minutes=25))
            self.submit("mch-growth-measurements", child, e, t, weight=w, length=length, head=head, muac=muac)
            if days >= 183:
                self.submit("mch-child-feeding", child, e, t, breastfeeding="Continuing with food", meals_per_day=2,
                            food_groups=2, foods="Rice gruel, biscuits", advice="Thicker feeds, add egg and dal, 3 meals and 2 snacks")
        t = self.at(self.today, 11, 0)
        e = self.encounter(child, t, None, "in_progress")
        self.submit("mch-growth-measurements", child, e, t, weight=6.70, length=71.4, head=44.8, muac=11.8, oedema="None",
                    temperature=37.0)
        self.submit("mch-wasting-assessment", child, e, t + timedelta(minutes=10), user=self.doctor, oedema="None",
                    muac=11.8, weight=6.70, length=71.4, wfl_z=-2.4, appetite_test="Pass", medical_complications=False,
                    wasting_class="Moderate wasting", wasting_plan="Take-home ration and follow-up")
        self.submit("mch-child-feeding", child, e, t + timedelta(minutes=15), breastfeeding="Continuing with food",
                    meals_per_day=2, food_groups=2, foods="Rice gruel, biscuits",
                    advice="3 meals and 2 snacks a day; add egg, dal, oil or ghee to each meal. Review in 2 weeks.",
                    next_visit=self.today + timedelta(days=14))
        # Sreeja came with Aarav today.
        self.encounter(mother, self.at(self.today, 10, 55), None, "in_progress")
        self.link(mother, child, born + timedelta(hours=2))
        self.log("Sreeja Menon and Aarav: 10 growth visits, today MUAC 11.8")


def remove_demo(log=print):
    """Soft-delete the demo patients (found by their demo phone prefix) and their encounters."""
    patients = Patient.objects.filter(phone_number__startswith=DEMO_PHONE_PREFIX, deleted=False)
    n = 0
    for p in patients:
        Encounter.objects.filter(patient=p).update(deleted=True)
        p.deleted = True
        p.save(update_fields=["deleted"])
        n += 1
    log(f"Removed {n} demo patients")


def _facility(ref):
    try:
        return Facility.objects.get(external_id=ref)
    except Exception:  # noqa: BLE001 - not a UUID: try the name
        matches = Facility.objects.filter(name__iexact=ref, deleted=False)
        if matches.count() != 1:
            raise CareApiError(f"Facility {ref!r} not found (or not unique); pass its id") from None
        return matches.get()


def main():
    if not settings.DEBUG and os.environ.get("MCH_ALLOW_PRODUCTION") != "1":
        raise CareApiError("DEBUG is off. This loads fictional patients; set MCH_ALLOW_PRODUCTION=1 if you mean it.")
    if os.environ.get("MCH_REMOVE") == "1" or os.environ.get("MCH_RESET") == "1":
        remove_demo()
        if os.environ.get("MCH_REMOVE") == "1":
            return
    ref = os.environ.get("MCH_FACILITY")
    if not ref:
        raise CareApiError("Set MCH_FACILITY to the facility id or name")
    missing = [f.slug for f in MCH_FORMS if not Questionnaire.objects.filter(slug__iexact=f.slug).exists()]
    if missing:
        raise CareApiError(f"Run setup/install.py first; missing forms: {', '.join(missing)}")
    Story(_facility(ref)).run()
    print("MCH demo loaded")


main()
