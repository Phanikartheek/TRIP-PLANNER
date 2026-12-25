"""Offline scorer regression suite. Run from repo root with python -m evals.scenarios."""
import json
from statistics import median
from time import perf_counter_ns

from evals.harness import BenchmarkHarness

# Independent expected labels, separate from the evaluator's landmark dictionary.
DESTINATIONS = [
    ("North Goa", "Baga Beach", "Manali"),
    ("Manali", "Solang Valley", "Goa"),
    ("Vijayawada", "Prakasam Barrage", "Nellore"),
    ("Nellore", "Mypadu Beach", "Vijayawada"),
    ("Udaipur", "Lake Pichola", "Manali"),
    ("Goa", "Anjuna Beach", "Nellore"),
]


def scenarios():
    for city, landmark, other in DESTINATIONS:
        day = dict(city=city, morning=landmark, afternoon="Market", evening="Dinner")
        base = dict(destination_city=city, total_estimated_cost=10000, days=[day],
                    accommodation_recommendations=["Hotel"], packing_suggestions=["Water"])
        variants = [
            ("valid", {}, 100, 100, 100, True),
            ("tolerance", dict(total_estimated_cost=10500), 100, 100, 100, True),
            ("over_budget", dict(total_estimated_cost=14000), 20, 100, 100, False),
            ("missing_cost", dict(total_estimated_cost=None), 0, 100, 100, False),
            ("wrong_city", dict(days=[dict(day, city=other)]), 100, 0, 100, False),
            ("blank_evening", dict(days=[dict(day, evening=" ")]), 100, 100, 0, False),
            ("missing_afternoon", dict(days=[dict(day, afternoon=None)]), 100, 100, 0, False),
            ("partial_trip", dict(days=[day, dict(day, morning="")]), 100, 100, 50, True),
            ("mixed_cities", dict(days=[day, dict(day, city=other)]), 100, 50, 100, False),
            ("combined", dict(days=[dict(day, city=other, evening="")],
                              total_estimated_cost=15000), 0, 0, 0, False),
        ]
        for label, changes, budget, grounding, timing, passed in variants:
            yield f"{landmark}/{label}", {**base, **changes}, dict(
                budget_compliance=budget, landmark_grounding=grounding,
                temporal_completeness=timing, passed=passed)


def run():
    durations = []
    failures = []
    for name, trip, expected in scenarios():
        start = perf_counter_ns()
        actual = BenchmarkHarness.evaluate_itinerary(trip, requested_budget=10000)
        durations.append((perf_counter_ns() - start) / 1e6)
        if any(actual[key] != value for key, value in expected.items()):
            failures.append(dict(case=name, expected=expected, actual=actual))
    return dict(synthetic_cases=len(durations), matched=len(durations) - len(failures),
                scorer_median_ms=round(median(durations), 4), failures=failures)


if __name__ == "__main__":
    report = run()
    print(json.dumps(report, indent=2))
    raise SystemExit(int(bool(report["failures"])))
