#!/usr/bin/env python3
"""Install the MCH case in a CARE facility over CARE's REST API.

Creates (or updates) the risk tags, the MCH forms with their submit actions,
and the five MCH workspaces. Safe to run again: everything is matched by tag
name, form slug and workspace name. Needs only Python 3.10+ and an account
that can manage questionnaires, tags and workspaces (a superuser, or an
administrator of the facility).

    python3 setup/install.py --api https://care-api.example.org \\
        --username admin --facility <facility id>

The password is read from CARE_PASSWORD, or asked for. A bearer token in
CARE_TOKEN can be used instead.
"""

from __future__ import annotations

import argparse
import copy
import getpass
import json
import os
import sys
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))

from mch_forms import MCH_FORMS, TAGS  # noqa: E402

HERE = Path(__file__).parent


class Care:
    def __init__(self, api: str, token: str | None = None):
        self.api = api.rstrip("/")
        self.token = token

    def call(self, method: str, path: str, body=None, params=None):
        url = f"{self.api}{path}"
        if params:
            url += "?" + urllib.parse.urlencode(params)
        data = None if body is None else json.dumps(body).encode()
        req = urllib.request.Request(url, data=data, method=method)
        req.add_header("Accept", "application/json")
        if data is not None:
            req.add_header("Content-Type", "application/json")
        if self.token:
            req.add_header("Authorization", f"Bearer {self.token}")
        try:
            with urllib.request.urlopen(req) as res:
                raw = res.read()
        except urllib.error.HTTPError as e:
            detail = e.read().decode(errors="replace")[:2000]
            raise SystemExit(f"{method} {path} failed ({e.code}): {detail}") from None
        return json.loads(raw) if raw else None

    def login(self, username: str, password: str):
        self.token = self.call(
            "POST", "/api/v1/auth/login/", {"username": username, "password": password}
        )["access"]


def install_tags(care: Care, facility: str) -> dict[str, str]:
    existing = care.call(
        "GET",
        "/api/v1/tag_config/",
        params={"facility": facility, "facility_only": "true", "resource": "patient", "limit": 500},
    )["results"]
    by_name = {t["display"]: t for t in existing}
    ids = {}
    for key, (display, description, color) in TAGS.items():
        body = {
            "display": display,
            "description": description,
            "category": "clinical",
            "priority": 10,
            "status": "active",
            "metadata": {"color": color},
        }
        if display in by_name:
            tag = by_name[display]
            care.call("PUT", f"/api/v1/tag_config/{tag['id']}/", body)
        else:
            tag = care.call(
                "POST", "/api/v1/tag_config/", {**body, "resource": "patient", "facility": facility}
            )
        ids[key] = tag["id"]
    print(f"Tags: {len(ids)} ready")
    return ids


def with_tag_ids(value, tags: dict[str, str]):
    """Replace "@tag:<key>" placeholders in a form's actions with tag ids."""
    if isinstance(value, dict):
        return {k: with_tag_ids(v, tags) for k, v in value.items()}
    if isinstance(value, list):
        return [with_tag_ids(v, tags) for v in value]
    if isinstance(value, str) and value.startswith("@tag:"):
        return tags[value[5:]]
    return value


def role_organizations(care: Care, names: list[str] | None) -> list[str]:
    """The role organizations that may read the forms. CARE lists a form only
    to members of one of its organizations, and the plugin looks forms up by
    slug, so clinicians need to be in at least one."""
    roles = care.call("GET", "/api/v1/organization/", params={"org_type": "role", "limit": 200})["results"]
    if names:
        roles = [r for r in roles if r["name"] in names]
    return [r["id"] for r in roles]


def install_forms(care: Care, tags: dict[str, str], organizations: list[str]):
    created = updated = 0
    for form in MCH_FORMS:
        payload = with_tag_ids(form.payload(), tags)
        found = care.call("GET", "/api/v1/questionnaire/", params={"slug": form.slug, "limit": 1})
        if found["results"]:
            form_id = found["results"][0]["id"]
            care.call("PUT", f"/api/v1/questionnaire/{form_id}/", payload)
            updated += 1
        else:
            form_id = care.call(
                "POST",
                "/api/v1/questionnaire/",
                {**payload, "auth_context": "instance", "organizations": organizations},
            )["id"]
            created += 1
        care.call(
            "POST", f"/api/v1/questionnaire/{form_id}/set_organizations/", {"organizations": organizations}
        )
    print(f"Forms: {created} created, {updated} updated, readable by {len(organizations)} roles")


def facility_teams(care: Care, facility: str, names: list[str] | None) -> list[str]:
    """The facility's departments and teams that may use the workspaces. CARE
    offers a facility workspace only to members of one of them."""
    teams = care.call(
        "GET", f"/api/v1/facility/{facility}/organizations/", params={"limit": 200}
    )["results"]
    if names:
        teams = [t for t in teams if t["name"] in names]
    return [t["id"] for t in teams]


def install_workspaces(care: Care, facility: str, teams: list[str]):
    workspaces = json.loads((HERE / "workspaces.json").read_text())
    for ws in workspaces:
        body = {
            "name": ws["name"],
            "description": ws["description"],
            "template": copy.deepcopy(ws["template"]),
            "status": "active",
        }
        found = care.call(
            "GET", "/api/v1/workspace/", params={"facility": facility, "name": ws["name"], "limit": 50}
        )["results"]
        match = next((w for w in found if w["name"] == ws["name"]), None)
        if match:
            workspace_id = match["id"]
            care.call("PUT", f"/api/v1/workspace/{workspace_id}/", body)
        else:
            workspace_id = care.call(
                "POST",
                "/api/v1/workspace/",
                {**body, "auth_context": "facility", "facility": facility, "inherited": False},
            )["id"]
        care.call(
            "POST",
            f"/api/v1/workspace/{workspace_id}/set_facility_organizations/",
            {"facility_organizations": teams},
        )
    print(f"Workspaces: {len(workspaces)} ready for {len(teams)} teams")


def main():
    parser = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    parser.add_argument("--api", required=True, help="CARE API base URL")
    parser.add_argument("--facility", required=True, help="Facility id (UUID)")
    parser.add_argument("--username")
    parser.add_argument("--skip-workspaces", action="store_true")
    parser.add_argument(
        "--teams",
        nargs="*",
        help="Facility departments or teams that can use the workspaces (default: all of them)",
    )
    parser.add_argument(
        "--roles",
        nargs="*",
        help="Role organizations that can use the forms (default: every role organization)",
    )
    args = parser.parse_args()

    care = Care(args.api, os.environ.get("CARE_TOKEN"))
    if not care.token:
        if not args.username:
            parser.error("give --username, or a token in CARE_TOKEN")
        care.login(args.username, os.environ.get("CARE_PASSWORD") or getpass.getpass())
    tags = install_tags(care, args.facility)
    install_forms(care, tags, role_organizations(care, args.roles))
    if not args.skip_workspaces:
        install_workspaces(care, args.facility, facility_teams(care, args.facility, args.teams))
    print("MCH installed")


if __name__ == "__main__":
    main()
