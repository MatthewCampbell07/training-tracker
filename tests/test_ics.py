"""Checks the .ics with independent parsers (icalendar + recurring_ical_events), not with make_ics itself."""
import json
import subprocess
import sys
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from zoneinfo import ZoneInfo

import icalendar
import pytest
import recurring_ical_events

ROOT = Path(__file__).resolve().parent.parent
LONDON = ZoneInfo("Europe/London")
START = date(2026, 10, 1)
END = date(2026, 12, 23)
RETEST = date(2026, 12, 22)
SWITCH = date(2026, 10, 19)  # lifting moves from Mon/Wed/Fri to Tue/Thu/Sat
PLAN = json.loads((ROOT / "app" / "plan.json").read_text())
REST_FROM = date(2026, 11, 13)  # Fridays are full rest days from here
LIFTS = 34  # 35 planned, less Tue 8 Dec (rest date, burnt out)
MOVED = {date.fromisoformat(m["to"]): date.fromisoformat(m["from"]) for m in PLAN.get("moves", [])}


def build(tmp_path, *extra):
    out = tmp_path / "t.ics"
    subprocess.run([sys.executable, str(ROOT / "calendar" / "make_ics.py"), "--out", str(out), *extra], check=True)
    return icalendar.Calendar.from_ical(out.read_bytes())


def expand(cal):
    return recurring_ical_events.of(cal).between(datetime(2026, 9, 1, tzinfo=LONDON), datetime(2027, 3, 1, tzinfo=LONDON))


def starts(events, prefix):
    return sorted(e["DTSTART"].dt for e in events if str(e["SUMMARY"]).startswith(prefix))


@pytest.fixture(scope="module")
def events(tmp_path_factory):
    return expand(build(tmp_path_factory.mktemp("ics")))


def test_planned_lifts_on_the_right_days_with_right_week_numbers(events):
    lifts = [e for e in events if str(e["SUMMARY"]).startswith(("Session", "Retest"))]
    assert len(lifts) == LIFTS
    old = {0: "Session A", 2: "Session B", 4: "Session C"}
    new = {1: "Session A", 3: "Session B", 5: "Session C"}
    for e in lifts:
        d = MOVED.get(e["DTSTART"].dt.date(), e["DTSTART"].dt.date())
        expected = old if d < SWITCH else new
        week = (e["DTSTART"].dt.date() - START).days // 7 + 1
        title = str(e["SUMMARY"])
        assert f"week {week}" in title
        if d == RETEST:
            assert title.startswith("Retest")
        else:
            assert title.startswith(expected[d.weekday()])


def test_deload_tag_only_on_deload_weeks(events):
    for e in events:
        title = str(e["SUMMARY"])
        if title.startswith(("Session", "Retest")):
            week = (e["DTSTART"].dt.date() - START).days // 7 + 1
            assert ("(deload)" in title) == (week in PLAN["deloadWeeks"]), title


def test_deload_all_day_banners(events):
    deloads = sorted((e["DTSTART"].dt, e["DTEND"].dt) for e in events if str(e["SUMMARY"]).startswith("Deload"))
    assert deloads == [(date(2026, 11, 5), date(2026, 11, 12)), (date(2026, 12, 10), date(2026, 12, 17)),
                       (date(2026, 12, 17), date(2026, 12, 24))]


def test_clock_change_keeps_local_times(events):
    """Clocks go back at 02:00 on Sun 25 Oct 2026. Local times stay put, UTC shifts by an hour."""
    c = {d.date(): d for d in starts(events, "Session C")}
    assert c[date(2026, 10, 24)].astimezone(timezone.utc).hour == 9   # 10:00 BST
    assert c[date(2026, 11, 21)].astimezone(timezone.utc).hour == 10  # 10:00 GMT
    pm = {d.date(): d for d in starts(events, "Physio, evening")}
    assert pm[date(2026, 10, 24)].astimezone(timezone.utc).strftime("%H:%M") == "20:30"
    assert pm[date(2026, 10, 25)].astimezone(timezone.utc).strftime("%H:%M") == "21:30"
    assert all(d.astimezone(LONDON).strftime("%H:%M") == "21:30" for d in pm.values())


def test_daily_routines_cover_all_84_days(events):
    for prefix in ("Physio, evening", "Phone away"):
        days = [d.date() for d in starts(events, prefix)]
        assert len(days) == 84 and days[0] == START and days[-1] == END
    mornings = [d.date() for d in starts(events, "Weigh in") + starts(events, "Check-in")]
    assert sorted(mornings) == [START + timedelta(days=i) for i in range(84)]


def test_morning_times_match_office_and_home_days(events):
    for d in starts(events, "Weigh in") + starts(events, "Check-in"):
        key = str((d.weekday() + 1) % 7)
        assert d.astimezone(LONDON).strftime("%H:%M") == PLAN["calendar"]["physioAm"][key]


def test_weigh_ins_four_a_week_and_12_reviews(events):
    weigh = starts(events, "Weigh in")
    assert len(weigh) == 48
    assert {d.weekday() for d in weigh} == {0, 2, 4, 6}
    reviews = starts(events, "Weekly review")
    assert len(reviews) == 12 and all(d.weekday() == 6 for d in reviews)


def test_nothing_after_week_12(events):
    for e in events:
        if str(e["SUMMARY"]) == "Golf screen retest":  # deliberately 5 to 6 weeks after the 1 Dec screen
            continue
        d = e["DTSTART"].dt
        d = d.date() if isinstance(d, datetime) else d
        assert d <= END, e["SUMMARY"]


def test_timed_events_have_alerts(tmp_path):
    cal = build(tmp_path)
    for ev in cal.walk("VEVENT"):
        timed = isinstance(ev["DTSTART"].dt, datetime)
        assert bool(ev.walk("VALARM")) == timed, ev["SUMMARY"]


def test_golf_mode_drops_fridays_and_uses_2_sets(tmp_path):
    events = expand(build(tmp_path, "--golf-from", "2026-11-16"))
    lifts = [e for e in events if str(e["SUMMARY"]).startswith(("Session", "Retest"))]
    before = [e for e in lifts if e["DTSTART"].dt.date() < date(2026, 11, 16)]
    after = [e for e in lifts if e["DTSTART"].dt.date() >= date(2026, 11, 16)]
    assert len(before) == 19
    days = {MOVED.get(e["DTSTART"].dt.date(), e["DTSTART"].dt.date()).weekday() for e in after}  # by original day
    assert len(after) == 10 and days == {1, 3}
    assert all("Golf mode" in str(e["DESCRIPTION"]) for e in after)


def test_retest_is_wednesday_23_dec_not_christmas(events):
    retests = starts(events, "Retest")
    assert [d.date() for d in retests] == [RETEST]


def test_priority_lifts_get_4_sets_in_week_8(events):
    week8_a = next(e for e in events if str(e["SUMMARY"]) == "Session A, week 8")
    desc = str(week8_a["DESCRIPTION"])
    assert "DB floor press, neutral grip: 4 x 8-12 *" in desc
    assert "Goblet squat: 3 x 8-12" in desc


def test_golf_mobility_on_non_gym_days_only(events):
    mob = [d.date() for d in starts(events, "Golf mobility")]
    lift_days = {e["DTSTART"].dt.date() for e in events if str(e["SUMMARY"]).startswith(("Session", "Retest"))}
    rest = {d for d in (START + timedelta(days=i) for i in range(84))
            if (d.weekday() == 4 and d >= REST_FROM) or d in MOVED.values() or d.isoformat() in PLAN["restDates"]}
    assert len(mob) == 84 - LIFTS - len(rest - lift_days)
    assert not set(mob) & (lift_days | rest)
    times = {d: t.astimezone(LONDON).strftime("%H:%M") for d, t in zip(mob, starts(events, "Golf mobility"))}
    assert all(t == ("10:00" if d.weekday() >= 5 else "21:00") for d, t in times.items())


def test_one_off_move(events):
    """Sat 31 Oct Session C was moved to Sun 1 Nov: no lift and no mobility on the Saturday either."""
    c = {d.date(): d for d in starts(events, "Session C")}
    assert date(2026, 10, 31) not in c
    assert c[date(2026, 11, 1)].astimezone(LONDON).strftime("%H:%M") == "10:00"
    mob = {d.date() if isinstance(d, datetime) else d for d in starts(events, "Golf mobility")}
    assert date(2026, 10, 31) not in mob and date(2026, 11, 1) not in mob


def test_core_added_to_mobility_from_9_nov(events):
    mob = {e["DTSTART"].dt.date(): e for e in events if str(e["SUMMARY"]).startswith("Golf mobility")}
    assert str(mob[date(2026, 11, 4)]["SUMMARY"]) == "Golf mobility"
    assert str(mob[date(2026, 11, 9)]["SUMMARY"]) == "Golf mobility, then core"
    assert mob[date(2026, 11, 9)]["DTEND"].dt - mob[date(2026, 11, 9)]["DTSTART"].dt == timedelta(minutes=35)
    assert date(2026, 11, 10) not in mob


def test_golf_screen_retest_event(events):
    retest = [e for e in events if str(e["SUMMARY"]) == "Golf screen retest"]
    assert len(retest) == 1
    start = retest[0]["DTSTART"].dt.astimezone(LONDON)
    assert start.date() == date(2027, 1, 10) and start.strftime("%H:%M") == "10:00"
    assert "Left leg balance" in str(retest[0]["DESCRIPTION"])
