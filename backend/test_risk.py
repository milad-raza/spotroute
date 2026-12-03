"""Standalone unit-test for the risk classifier against the assessment spec.

The Django routing app exposes ``classify_checkpoint``; we replicate the rules
verbatim here so this file can run without bootstrapping Django.  Any time the
logic in ``routing/views.py`` changes, mirror it here.
"""

RISK_ORDER = ["Low", "Moderate", "High", "Severe", "No Travel"]
RISK_RANK = {n: i for i, n in enumerate(RISK_ORDER)}


def _classify_precip(kind: str, rate: float) -> str:
    if kind == "rain":
        if rate < 0.10: return "Low"
        if rate < 0.25: return "Moderate"
        if rate < 0.50: return "High"
        if rate < 1.00: return "Severe"
        return "No Travel"
    if rate < 0.5: return "Low"
    if rate < 1.0: return "Moderate"
    if rate < 2.0: return "High"
    if rate < 3.0: return "Severe"
    return "No Travel"


def _classify_wind(mph: float) -> str:
    if mph < 25: return "Low"
    if mph < 35: return "Moderate"
    if mph < 45: return "High"
    if mph < 55: return "Severe"
    return "No Travel"


def classify_checkpoint(wind_mph, rain_in_hr, snow_in_hr, load_lb):
    wind_lvl = _classify_wind(wind_mph)
    rain_lvl = _classify_precip("rain", rain_in_hr)
    snow_lvl = _classify_precip("snow", snow_in_hr)
    base = max([wind_lvl, rain_lvl, snow_lvl], key=lambda x: RISK_RANK[x])
    if wind_mph >= 55:
        final = "No Travel"
    elif 45 <= wind_mph < 55 and load_lb > 30_000:
        final = "No Travel"
    elif 35 <= wind_mph < 45 and load_lb > 40_000:
        final = "Severe"
    else:
        final = base
    return {"wind": wind_lvl, "rain": rain_lvl, "snow": snow_lvl, "overall": final}


# (wind, rain, snow, load, expected_overall, comment)
cases = [
    # Wind thresholds
    (10, 0, 0, 42000, "Low", "calm"),
    (30, 0, 0, 42000, "Moderate", "25-34 band"),
    (40, 0, 0, 35000, "High", "35-44 band w/o escalation"),
    (50, 0, 0, 25000, "Severe", "45-54 band w/o escalation"),
    (60, 0, 0, 42000, "No Travel", ">=55 always No Travel"),
    # Load-rule escalations
    (50, 0, 0, 35000, "No Travel", "45-54 + >30k => No Travel"),
    (40, 0, 0, 50000, "Severe", "35-44 + >40k => Severe"),
    (40, 0, 0, 20000, "High", "35-44 + <=40k => High"),
    # Rain thresholds
    (5, 0.05, 0, 42000, "Low", "rain <0.10"),
    (5, 0.20, 0, 42000, "Moderate", "rain 0.10-0.25"),
    (5, 0.40, 0, 42000, "High", "rain 0.25-0.50"),
    (5, 0.75, 0, 42000, "Severe", "rain 0.50-1.00"),
    (5, 1.50, 0, 42000, "No Travel", "rain >1.00"),
    # Snow thresholds
    (5, 0, 0.30, 42000, "Low", "snow <0.5"),
    (5, 0, 0.75, 42000, "Moderate", "snow 0.5-1.0"),
    (5, 0, 1.50, 42000, "High", "snow 1.0-2.0"),
    (5, 0, 2.50, 42000, "Severe", "snow 2.0-3.0"),
    (5, 0, 4.00, 42000, "No Travel", "snow >3.0"),
    # Combined: take the worst of any
    (30, 0.40, 0, 35000, "High", "moderate wind + high rain"),
    (45, 0, 0, 25000, "Severe", "severe wind with light load"),
    (60, 0, 0, 5000, "No Travel", ">55 even with light load"),
]
fail = 0
for w, r, s, l, expected, note in cases:
    got = classify_checkpoint(w, r, s, l)["overall"]
    ok = "OK " if got == expected else "FAIL"
    if got != expected:
        fail += 1
    print(f"{ok} [{note:30s}] wind={w} rain={r} snow={s} load={l} -> {got} (expected {expected})")
print(f"\n{len(cases) - fail}/{len(cases)} risk tests passed.")
