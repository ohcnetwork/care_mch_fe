#!/usr/bin/env python3
"""Write src/groups/schemas.json: the child questions of the plugin's
registered question groups, taken from the forms in mch_forms.py, so the form
the installer creates and the group the plugin registers never drift apart.

    python3 setup/export_group_schemas.py [--check]
"""

import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
from mch_forms import MCH_FORMS  # noqa: E402

OUT = Path(__file__).parent.parent / "src" / "groups" / "schemas.json"
KEEP = ("link_id", "text", "type", "required", "repeats", "code", "unit", "is_observation", "collect_time", "answer_option")


def schemas():
    out = {}
    for form in MCH_FORMS:
        for q in form.questions:
            kind = q.get("structured_type")
            if q["type"] != "group" or not kind:
                continue
            fields = []
            for child in q["questions"]:
                field = {k: child[k] for k in KEEP if k in child}
                field["link_id"] = child["link_id"].split("__", 1)[1]
                fields.append(field)
            out[kind.split(".", 1)[1]] = fields
    return out


if __name__ == "__main__":
    text = json.dumps(schemas(), indent=2, ensure_ascii=False) + "\n"
    if "--check" in sys.argv:
        sys.exit(0 if OUT.exists() and OUT.read_text() == text else "src/groups/schemas.json is out of date")
    OUT.write_text(text)
    print(f"Wrote {OUT}")
