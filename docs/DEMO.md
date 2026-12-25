# Demo guide

[Project overview](../README.md) · [Architecture](ARCHITECTURE.md)

## Three-minute walkthrough without a provider key

1. Start the [README demo](../README.md). Open [the dashboard](http://127.0.0.1:18080/) and enter Bengaluru, Mysuru, two days, two travelers and ₹14,000. Leave the form unsubmitted.
2. Open [API documentation](http://127.0.0.1:18080/docs). Show how `POST /api/plan-trip` creates a job and `GET /api/status/{job_id}` returns progress. Explain why measuring submission latency alone misses the wait for a finished plan.
3. Open the [verified CI run](https://github.com/Phanikartheek/TRIP-PLANNER/actions/runs/51865426834). In the rollback step, show how the original container ID is checked after a failed replacement.
4. Stop the demo with `docker stop trip-demo`. For a live metrics walkthrough, use the [monitoring lab](LOCAL_MONITORING.md). It starts a separate API on port 18081. Requests to port 18080 will not appear there.

## Optional live request

Only run this section if you have a provider key and accept potential usage charges. Use synthetic details. The sample assumes `GROQ_API_KEY` is already set in the current PowerShell environment. Keep credentials out of source control, screenshots and command history. Anyone with Docker administrator access can inspect container environment variables.

```powershell
if (-not $env:GROQ_API_KEY) { throw "Missing GROQ_API_KEY" }
docker run --rm -d --name trip-live -e GROQ_API_KEY -p 127.0.0.1:18082:8000 trip-planner:demo
```

Once the server starts, submit a single request.

```powershell
$api = "http://127.0.0.1:18082/api"
$health = Invoke-RestMethod "$api/health"
if (-not $health.groq_configured) { throw "Check provider configuration" }
$body = @{
    origin = "Bengaluru"
    cities = "Mysuru"
    interests = "Heritage sites and local food"
    trip_length = 2
    travelers = 2
    budget = 14000
    currency = "INR"
    travel_mode = "domestic"
} | ConvertTo-Json
$job = Invoke-RestMethod -Method Post -Uri "$api/plan-trip" -ContentType "application/json" -Body $body
$job.job_id
```

Check the same job again after a few seconds. Repeating the POST may start another paid request.

```powershell
$state = Invoke-RestMethod "$api/status/$($job.job_id)"
$state.status
```

On `complete`, inspect `$state.result` and compare the estimated total with ₹14,000. Check whether both days have usable morning, afternoon and evening plans. On `failed`, inspect the error locally before retrying. Provider configuration alone does not establish available quota or a valid model.

Stop the demo with `docker stop trip-live`. This removes the disposable container, including local job data.

## Troubleshooting

| Symptom | Check |
| --- | --- |
| Docker daemon unavailable | Start Docker Desktop and select Linux containers. |
| Port already in use | Inspect `docker ps` and choose an unused host port. Update the corresponding URLs. |
| Health returns OK but planning fails | Check provider configuration, quota and model availability. Health only confirms API availability. |
| Dashboard shows no AI activity | Health requests only exercise HTTP metrics. Review scrape health and HTTP counts first. |
