# Trip Planner monitoring lab

Use Docker Desktop with Linux containers and Python 3.10+ in PowerShell at the repository root. This creates a separate disposable app on port 18081. No AWS account or AI provider key is required. Use synthetic data only. This localhost lab permits anonymous dashboard viewing and unauthenticated metrics. Do not expose these ports or use this configuration on a server.

```powershell
$env:LAB_ADMIN_PASSWORD = [guid]::NewGuid().ToString('N')
docker compose -f compose.monitoring.yml up -d --build
python scripts/verify_monitoring.py
Start-Process http://127.0.0.1:13000/d/trip-overview
```

The verifier exercises the HTTP health route, checks all six Grafana queries and waits for Prometheus to see a successful request. Generate more traffic for the rate panel.

```powershell
1..30 | ForEach-Object {
    Invoke-RestMethod http://127.0.0.1:18081/api/health | Out-Null
    Start-Sleep -Seconds 1
}
```

Prometheus scrapes every five seconds. Allow at least two samples for rates. Inspect [targets](http://127.0.0.1:19090/targets) if the dashboard is empty. Scrape health measures reachability of the metrics endpoint. HTTP latency covers up to 1,000 recent responses in one process. AI jobs remain idle during the health drill. Counters reset after an API restart. Prometheus retains up to six hours of history.

## Cleanup

Run in the same shell. This removes the lab containers and lab volumes including temporary metrics. Images stay cached.

```powershell
docker compose -f compose.monitoring.yml down -v
Remove-Item Env:LAB_ADMIN_PASSWORD
```
