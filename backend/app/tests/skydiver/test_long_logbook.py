"""A logbook at the jump cap (plan item 3.1) against PostgreSQL: every read that
serves it stays paged or bounded, and export, restore, CSV and print still work.

Timings go to stderr (run with `-s` to read them). They are measurements on the
machine that runs the tests, not limits: the assertions are on sizes and page
bounds only (a restore took 9 s on an idle machine and 104 s on a loaded one).
"""

import sys
import time
import uuid
from collections.abc import Iterator
from dataclasses import dataclass
from typing import Any

import httpx2
import pytest
from fastapi.testclient import TestClient

from app.main import create_app
from app.skydiver.logbook.policy import MAX_JUMPS
from app.skydiver.records.api import PASSWORD_HEADER
from app.tests.skydiver.support import PASSWORD, Accounts, seed_jumps

PREFIX = "/api/skydiver/v1"


@dataclass
class Long:
    client: TestClient
    accounts: Accounts
    owner: str
    timings: dict[str, float]

    def call(self, method: str, path: str, secret: str | None = None, **kw: Any) -> httpx2.Response:  # fmt: skip
        headers = {"authorization": f"Bearer {secret or self.owner}"}
        headers |= kw.pop("headers", {})
        started = time.perf_counter()
        response = self.client.request(method, PREFIX + path, headers=headers, **kw)
        self.timings[f"{method} {path.split('?')[0]}"] = time.perf_counter() - started
        return response

    def ok(self, method: str, path: str, secret: str | None = None, **kw: Any) -> Any:
        response = self.call(method, path, secret, **kw)
        assert 200 <= response.status_code < 300, (path, response.text[:300])
        return response.json() if "json" in response.headers.get("content-type", "") else response.content  # fmt: skip


def _report(timings: dict[str, float]) -> None:
    for name, value in sorted(timings.items()):
        shown = f"{value:.1f} MiB" if name.endswith("MiB") else f"{value * 1000:.0f} ms"
        print(f"long logbook: {name}: {shown}", file=sys.stderr)


@pytest.fixture(scope="module")
def long() -> Iterator[Long]:
    accounts = Accounts.create()
    with TestClient(create_app(include_legacy=False)) as client:
        owner = accounts.session()
        timings: dict[str, float] = {}
        state = Long(client, accounts, owner, timings)
        viewer = accounts.service.current_viewer(secret=owner)
        place = state.ok("POST", "/places", json={"name": "Home field", "country": "PT"})  # fmt: skip
        main = state.ok(
            "POST", "/gear/components",
            json={"client_key": str(uuid.uuid4()), "kind": "main", "label": "Main",
                  "relation": "owned", "canopy_size_sqft": 170},
        )["component"]  # fmt: skip
        started = time.perf_counter()
        # One short of the cap: the last jump is logged by hand below.
        seed_jumps(
            viewer.person_id, MAX_JUMPS - 1, place_id=uuid.UUID(place["id"]),
            component_ids=[uuid.UUID(main["id"])],
        )  # fmt: skip
        timings["seed (bulk insert)"] = time.perf_counter() - started
        yield state
        _report(timings)


def test_the_cap_is_twenty_thousand() -> None:
    assert MAX_JUMPS == 20_000


def test_the_last_jump_under_the_cap_is_saved_and_the_next_refused(long: Long) -> None:
    place = long.ok("GET", "/places")[0]["id"]
    body = {"jumped_on": "2026-01-01", "jump_type": "belly", "place_id": place}
    made = long.call("POST", "/jumps", json=body | {"client_key": str(uuid.uuid4()), "jump_number": 30_000})  # fmt: skip
    assert made.status_code == 201, made.text
    refused = long.call("POST", "/jumps", json=body | {"client_key": str(uuid.uuid4()), "jump_number": 30_001})  # fmt: skip
    assert (refused.status_code, refused.json()["detail"]) == (
        409,
        "jump_limit_reached",
    )


def test_the_list_is_paged(long: Long) -> None:
    page = long.ok("GET", "/jumps", params={"limit": 50})
    assert len(page["items"]) == 50 and page["recorded_total"] == MAX_JUMPS
    for _ in range(3):
        page = long.ok("GET", "/jumps", params={"limit": 50, "cursor": page["next_cursor"]})  # fmt: skip
        assert len(page["items"]) == 50
    filtered = long.ok("GET", "/jumps", params={"limit": 50, "from_date": "2010-01-01", "to_date": "2010-12-31"})  # fmt: skip
    assert filtered["matched"]["jumps"] == 365 * 6


def test_printing_reads_a_range_in_pages_of_two_hundred(long: Long) -> None:
    page = long.ok("GET", "/jumps/in-order", params={"from_on": "2012-01-01", "until_on": "2012-12-31", "limit": 200})  # fmt: skip
    assert len(page["items"]) == 200 and page["next_cursor"]
    # 2008 to 2011: 1,461 days at six a day.
    assert page["brought_forward"]["jumps"] == 1461 * 6


def test_suggestions_and_summaries_answer_in_bounded_size(long: Long) -> None:
    numbering = long.ok("GET", "/jumps/numbering")
    assert numbering["highest"] == 30_000 and len(numbering["gaps"]) <= 10
    long.ok("GET", "/jumps/wing-loading")
    history = long.ok("GET", "/history")
    stats = long.ok("GET", "/history/stats")
    milestones = long.ok("GET", "/history/milestones")
    assert stats and history and milestones is not None


def test_the_csv_has_every_jump(long: Long) -> None:
    sheet = long.ok("GET", "/records/spreadsheet")
    assert sheet.count(b"\n") == MAX_JUMPS + 1  # the headings and one line a jump
    long.timings["size of the CSV, MiB"] = len(sheet) / 1024 / 1024


def test_the_export_restores_into_an_empty_account(long: Long) -> None:
    exported = long.call("GET", "/records/export")
    assert exported.status_code == 200, exported.text[:300]
    archive = exported.content
    long.timings["size of the export, MiB"] = len(archive) / 1024 / 1024
    target = long.accounts.session()
    headers = {"content-type": "application/json"}
    check = long.call("POST", "/records/restore/check", target, content=archive, headers=headers)  # fmt: skip
    assert check.status_code == 200, check.text
    assert check.json()["counts"]["jumps"] == MAX_JUMPS
    restored = long.call(
        "POST", "/records/restore", target, content=archive,
        headers=headers | {PASSWORD_HEADER: PASSWORD},
    )  # fmt: skip
    assert restored.status_code == 200, restored.text
    assert long.ok("GET", "/jumps", target, params={"limit": 1})["recorded_total"] == MAX_JUMPS  # fmt: skip


def test_an_import_check_shows_no_room_left(long: Long) -> None:
    raw = b"Date,Dropzone\n2024-01-01,Home field\n"
    check = long.call(
        "POST", "/jumps/import/check", content=raw,
        headers={"content-type": "text/csv"}, params={"country": "PT"},
    )  # fmt: skip
    assert check.status_code == 200, check.text
    assert (check.json()["rows_ok"], check.json()["room"]) == (1, 0)


def test_wing_loading_reads_stay_linear_before_statistics_catch_up() -> None:
    """Right after a bulk write (an import or a restore) PostgreSQL's row estimates
    are stale. The per-jump main canopy must then still be found by index, not by
    joining every jump to every jump's aggregate (174 s measured at the cap)."""
    from sqlalchemy import text
    from sqlmodel import Session, col, select

    from app.core.db import engine
    from app.skydiver.access.policy import Actor
    from app.skydiver.logbook.store import main_canopy_columns
    from app.skydiver.logbook.tables import SkydiverJump as J

    actor = Actor(
        account_id=uuid.uuid4(), person_id=uuid.uuid4(),
        email_verified=True, roles=frozenset(),
    )  # fmt: skip
    mains, size = main_canopy_columns(actor)
    query = select(col(J.exit_weight_grams), mains, size).where(
        col(J.owner_person_id) == actor.person_id
    )
    with Session(engine) as session:
        compiled = query.compile(engine, compile_kwargs={"literal_binds": True})
        plan = "\n".join(
            row[0] for row in session.execute(text(f"EXPLAIN {compiled}")).all()
        )
    # Per jump, a lookup by its own id (a subplan), never a join of every jump
    # against an aggregate over all of them.
    assert "SubPlan" in plan, plan
    assert "ix_skydiver_jump_component_owner_person_id" not in plan, plan
    assert "Left Join" not in plan and "GroupAggregate" not in plan, plan
