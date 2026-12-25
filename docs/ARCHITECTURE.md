# Architecture and failure handling

[Project overview](../README.md) · [Demo](DEMO.md)

## Planning a trip

The FastAPI process serves the frontend and runs background tasks. A job ID lets the client request status without holding the original HTTP connection open.

```mermaid
sequenceDiagram
    actor User as Traveler
    participant Client as Web app
    participant API as FastAPI
    participant DB as Job repository
    participant Task as Planning task
    User->>Client: Enter cities, interests and budget
    Client->>API: POST /api/plan-trip
    API->>DB: Create pending job
    API->>Task: Schedule background work
    API-->>Client: Job ID
    Task->>DB: Mark running
    loop While work is in progress
        Client->>API: GET /api/status/{job_id}
        API->>DB: Read status
        DB-->>API: Current state
        API-->>Client: Status and available result
    end
    alt Planning succeeds
        Task->>DB: Store completed itinerary
    else Timeout or error
        Task->>DB: Record failure
    end
    Client->>API: Fetch final status
    API->>DB: Read terminal state
    API-->>Client: Result or failure
```

The diagram follows a new, valid request. The [API](../backend/src/trip_planner/api/app.py) also checks for duplicate work. The [schema](../backend/src/trip_planner/schemas/models.py) constrains duration to 1–30 days and group size to 1–20 travelers.

The [orchestrator](../backend/src/trip_planner/patterns/orchestrator.py) decides when to split a trip into city tasks. The single-city path uses [CrewAI](../backend/src/trip_planner/crew.py). Inspect the [agent roles](../backend/src/trip_planner/config/agents.yaml) and [task definitions](../backend/src/trip_planner/config/tasks.yaml) alongside the Python logic.

## Reliability boundaries

| Condition | Behavior | Consequence |
| --- | --- | --- |
| Concurrent planning requests | A process-local semaphore defaults to two AI jobs. | Extra processes multiply capacity and provider demand. |
| Slow provider | The API waits up to 900 seconds for the planning thread. | A timeout can leave synchronous provider work running. |
| Process restart | Job records can persist in the [database](../backend/src/trip_planner/api/db.py). Running tasks live in memory. | A record alone cannot resume an interrupted task. |
| Invalid release | The [local release script](../scripts/local_release.py) checks JSON health and dashboard HTML. | Recovery requires a previous healthy container. It does not migrate data. |

## Monitoring

```mermaid
flowchart LR
    Browser[Browser] -->|HTTP| API[FastAPI]
    API --> Registry[In-memory registry]
    Jobs[AI tasks] --> Registry
    Prom[Prometheus] -->|Scrape every 5 seconds| Endpoint[Metrics endpoint]
    Endpoint --> Registry
    Grafana[Grafana] -->|PromQL| Prom
```

The [registry](../backend/src/trip_planner/api/metrics.py) keeps separate rolling windows of up to 1,000 HTTP responses and 1,000 successful generations. HTTP timing ends after the final response body. A quick job submission can precede a slow itinerary generation.

The JSON endpoint `GET /api/metrics` includes a database job count. The Prometheus endpoint `GET /api/metrics?format=prometheus` exports a fixed set of process metrics without querying job storage. Scrapes are excluded from HTTP latency. The [dashboard](../monitoring/overview.json) tracks one process. Its percentile gauges cannot be averaged into a fleet-wide percentile.

The [local stack](../compose.monitoring.yml) binds to loopback and allows anonymous dashboard viewing. Keep it local. A shared deployment needs authenticated access, persistent storage and an explicit worker recovery strategy.
