import pytest

from evals.harness import BenchmarkHarness
from evals.scenarios import scenarios


@pytest.mark.parametrize(("name", "trip", "expected"), list(scenarios()))
def test_api_day_scores(name, trip, expected):
    actual = BenchmarkHarness.evaluate_itinerary(trip, requested_budget=10000)
    for metric, value in expected.items():
        assert actual[metric] == value, (name, metric)
