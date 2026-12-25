import asyncio
from concurrent.futures import ThreadPoolExecutor

import pytest
from trip_planner.api.metrics import HTTPMetricsMiddleware, MetricsRegistry


def exercise(status=200, path="/api/trips", crash=False):
    registry = MetricsRegistry()
    sent = []

    async def send(message):
        sent.append(message)

    async def app(scope, receive, send):
        if crash:
            raise RuntimeError("private details")
        await send({"type": "http.response.start", "status": status})
        await send({"type": "http.response.body", "body": b"secret", "more_body": True})
        await send({"type": "http.response.body", "body": b"end"})

    middleware = HTTPMetricsMiddleware(app, registry)
    call = middleware({"type": "http", "path": path}, None, send)
    if crash:
        with pytest.raises(RuntimeError, match="private details"):
            asyncio.run(call)
    else:
        asyncio.run(call)
        assert len(sent) == 3 and sent[0]["status"] == status
    return registry.get_metrics_summary()


@pytest.mark.parametrize("status", [200, 302, 401, 413, 429, 503])
def test_response_classes(status):
    summary = exercise(status)
    assert summary["http_status_counts"] == {f"{status // 100}xx": 1}
    assert summary["http_latency_samples"] == 1
    assert summary["http_exceptions"] == 0
    assert "secret" not in str(summary)


def test_failure_propagates_without_recording_details():
    summary = exercise(crash=True)
    assert summary["http_exceptions"] == 1
    assert summary["http_status_counts"] == {"5xx": 1}
    assert "private details" not in str(summary)


def test_scrapes_excluded():
    assert exercise(path="/api/metrics")["http_latency_samples"] == 0


def test_window_and_reset():
    registry = MetricsRegistry()
    for i in range(1001):
        registry.record_generation_success(i)
        registry.record_http(200, i, False)
    summary = registry.get_metrics_summary()
    assert summary["latency_samples"] == summary["http_latency_samples"] == 1000
    assert summary["generation_latency_seconds"] == summary["http_latency_ms"]
    assert summary["http_latency_ms"]["min"] == 1
    assert summary["http_latency_ms"]["p95"] == 950.05
    registry.reset()
    assert registry.get_metrics_summary()["http_status_counts"] == {}


def test_concurrent_updates():
    registry = MetricsRegistry()
    with ThreadPoolExecutor(max_workers=8) as pool:
        list(pool.map(lambda i: registry.record_http(200, i, False), range(2500)))
    summary = registry.get_metrics_summary()
    assert summary["http_status_counts"] == {"2xx": 2500}
    assert summary["http_latency_samples"] == 1000


def test_prometheus_fixed_labels():
    registry = MetricsRegistry()
    registry.record_http(503, 125, False)
    registry.record_provider_fallback("private", "sensitive")
    output = registry.prometheus_text()
    assert 'trip_http_requests_total{status_class="5xx"} 1\n' in output
    assert 'trip_http_latency_milliseconds{stat="p95"} 125' in output
    assert "private" not in output
    assert "sensitive" not in output
    assert output.endswith("\n")
