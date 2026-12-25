# AI Trip Planner

Plan a trip within India from a starting city, a list of destinations, a budget and the group's interests. The app returns a job ID so the traveler can follow progress, revise the itinerary and export it as a PDF or calendar file.

**Python · FastAPI · CrewAI · Docker · GitHub Actions · Prometheus · Grafana**

[Architecture](docs/ARCHITECTURE.md) · [Local demo](docs/DEMO.md) · [CI evidence](https://github.com/Phanikartheek/TRIP-PLANNER/actions/runs/51865426834) · [Monitoring](docs/LOCAL_MONITORING.md)

## A trip request in practice

Two travelers have ₹14,000 for two days in Mysuru, starting from Bengaluru. They prefer heritage sites and local food. The planner needs to fit activities into each day and make costs visible. If the estimate exceeds the budget, the traveler can revise the plan before exporting it.

The current planning API accepts domestic trips in India. Treat prices and schedules as estimates and confirm them with providers before booking.

![Trip Planner dashboard running locally without a provider key](docs/images/desktop.jpg)

[View the filled Bengaluru–Mysuru request](docs/images/request.jpg) · [Run the 60 offline scoring checks](docs/OFFLINE_EVALUATION.md)

## How the request moves through the system

```mermaid
flowchart LR
    UI[Browser] -->|Submit trip| API[FastAPI]
    API -->|Return job ID| UI
    API -->|Schedule| Worker[Planning task]
    Worker -->|Single city| Crew[CrewAI planner]
    Worker -->|Multiple cities| Cities[City workers]
    Crew --> Result[Itinerary]
    Cities --> Result
    Result --> Store[(Job storage)]
    UI -->|Poll status| API
    API -->|Read job| Store
```

| Engineering question | Implementation | Evidence |
| --- | --- | --- |
| How can several cities share a trip budget? | [City orchestration](backend/src/trip_planner/patterns/orchestrator.py) | [Worker tests](backend/tests/test_orchestrator_part_d.py) |
| What happens when a plan costs too much? | [Planning and budget checks](backend/src/trip_planner/api/app.py) | [Budget boundary tests](backend/tests/test_budget_ceiling_validation.py) |
| How can we separate slow HTTP requests from slow AI jobs? | [Process-local metrics](backend/src/trip_planner/api/metrics.py) | [Metrics tests](backend/tests/test_http_metrics.py) |
| Can a local release recover after a failed start? | [Release script](scripts/local_release.py) | [Rollback drill](docs/LOCAL_RELEASE.md) |

## Run the dashboard locally

With Git, Docker Desktop in Linux container mode and Python 3.10+ installed, run these commands in Windows PowerShell.

```powershell
git clone https://github.com/Phanikartheek/TRIP-PLANNER.git
Set-Location TRIP-PLANNER
docker build -t trip-planner:demo .
docker run --rm -d --name trip-demo -p 127.0.0.1:18080:8000 trip-planner:demo
```

Once the API starts, check its response and open the dashboard.

```powershell
Invoke-RestMethod http://127.0.0.1:18080/api/health
Start-Process http://127.0.0.1:18080/
```

Expect `status` to be `ok`. The dashboard and health check work without credentials. Generating an itinerary requires `GROQ_API_KEY` and may incur provider charges. See the [demo guide](docs/DEMO.md) for an example request and a separate monitoring exercise.

Stop the disposable demo with `docker stop trip-demo`. This removes the container and its temporary data. Remove the cached image with `docker image rm trip-planner:demo`.

## What was verified

[GitHub Actions run 51865426834](https://github.com/Phanikartheek/TRIP-PLANNER/actions/runs/51865426834) recorded **176 passing tests and 17 deselected**. The [workflow](.github/workflows/ci.yml) excludes tests matching `test_crew`. The run also built the image, checked the API and frontend, restored a previous container after a deliberate startup failure, and verified six Grafana queries against Prometheus.

The [offline benchmark](evals/harness.py) checks two fixed examples. Live model accuracy, end-to-end generation time and uptime remain unmeasured. The [regression suite](evals/scenarios.py) checks 60 synthetic scoring cases separately from the two examples.

## Operational notes

- [Architecture and failure handling](docs/ARCHITECTURE.md)
- [Local deployment and rollback](docs/LOCAL_RELEASE.md)
- [Grafana setup and cleanup](docs/LOCAL_MONITORING.md)
- [Database scaling](docs/DATABASE_SCALABILITY.md) and [job queue design](docs/JOB_QUEUE_SCALABILITY.md)
- [Backup and recovery](docs/BACKUP_AND_RECOVERY.md)

## Credits and license

Built with [CrewAI](https://crewai.com), [FastAPI](https://fastapi.tiangolo.com), [Leaflet](https://leafletjs.com), [OpenStreetMap](https://www.openstreetmap.org/copyright) and [Open-Meteo](https://open-meteo.com). The project declares the MIT License.
