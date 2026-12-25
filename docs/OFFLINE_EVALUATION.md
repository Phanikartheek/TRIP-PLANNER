# Trip Planner scoring regression report

The planner returns morning, afternoon and evening strings. The previous scorer read
only activities, so it missed misplaced landmarks and penalized complete API days.

| Suite | Before (3d48a53) | After |
| --- | ---: | ---: |
| Synthetic cases matching all expected labels | 12/60 | 60/60 |

Six landmarks across five destinations each have ten variants. They cover valid days,
the 5% budget boundary, excessive and missing costs, incorrect cities, empty slots,
partial trips, mixed-city errors and combined faults. Correct rejection counts as a match.
Each case compares budget, landmark and time scores plus the overall pass decision.
The 80-point threshold permits partial days on a multi-day trip. A known wrong-city
match now fails even above 80. API slots take precedence over legacy activities.

Run from the repository root with Python and pytest installed.

```powershell
python -m evals.scenarios
python -m pytest backend/tests/test_harness.py backend/tests/test_scenarios.py -q
```

The CLI emits JSON and exits nonzero on a mismatch. Median scorer time was 0.0094 ms
in one local Python 3.12 run. Timing varies by machine. These fixtures use a small
landmark dictionary and synthetic itinerary fragments. Unknown places are unchecked,
and shared names or transit descriptions can cause false positives. No model, network
or database is used. Live itinerary quality and end-to-end latency remain unmeasured.
