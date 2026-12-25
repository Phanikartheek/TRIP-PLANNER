"""
Thread-safe production observability metrics for Trip Planner.
Tracks throughput, latencies (avg, P50, P95, P99), error breakdowns,
provider rate limits, and job lifecycles without leaking secrets or PII.
"""

import threading
import time
from collections import deque
from typing import Any

from starlette.types import ASGIApp, Message, Receive, Scope, Send


class MetricsRegistry:
    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._total_requests: int = 0
        self._successful_generations: int = 0
        self._failed_generations: int = 0
        self._provider_rate_limits: int = 0
        self._provider_timeouts: int = 0
        self._provider_fallbacks: int = 0
        self._fallbacks_by_transition: dict[str, int] = {}
        self._validation_failures: int = 0
        self._retries_total: int = 0
        self._expired_jobs: int = 0
        self._active_jobs: int = 0
        self._generation_durations: deque[float] = deque(maxlen=1000)
        self._http_ms: deque[float] = deque(maxlen=1000)
        self._http_counts: dict[str, int] = {}
        self._http_exceptions = 0
        self._start_time: float = time.time()

    def record_request(self) -> None:
        with self._lock:
            self._total_requests += 1

    def record_generation_success(self, duration_sec: float) -> None:
        with self._lock:
            self._successful_generations += 1
            self._generation_durations.append(round(duration_sec, 2))

    def record_http(self, status: int, elapsed_ms: float, failed: bool) -> None:
        bucket = f"{status // 100}xx" if 100 <= status < 600 else "incomplete"
        with self._lock:
            self._http_ms.append(elapsed_ms)
            self._http_counts[bucket] = self._http_counts.get(bucket, 0) + 1
            self._http_exceptions += int(failed)

    def record_generation_failure(self, category: str = "general") -> None:
        with self._lock:
            self._failed_generations += 1
            cat_lower = category.lower()
            if "rate_limit" in cat_lower or "429" in cat_lower:
                self._provider_rate_limits += 1
            elif "timeout" in cat_lower:
                self._provider_timeouts += 1
            elif "validation" in cat_lower:
                self._validation_failures += 1

    def record_provider_429(self) -> None:
        with self._lock:
            self._provider_rate_limits += 1

    def record_provider_timeout(self) -> None:
        with self._lock:
            self._provider_timeouts += 1

    def record_provider_fallback(self, from_model: str = "", to_model: str = "") -> None:
        with self._lock:
            self._provider_fallbacks += 1
            if from_model and to_model:
                trans = f"{from_model} -> {to_model}"
                self._fallbacks_by_transition[trans] = self._fallbacks_by_transition.get(trans, 0) + 1

    def record_validation_failure(self) -> None:
        with self._lock:
            self._validation_failures += 1

    def record_retry(self) -> None:
        with self._lock:
            self._retries_total += 1

    def record_job_expired(self) -> None:
        with self._lock:
            self._expired_jobs += 1

    def set_active_jobs(self, count: int) -> None:
        with self._lock:
            self._active_jobs = max(0, count)

    def inc_active_jobs(self) -> None:
        with self._lock:
            self._active_jobs += 1

    def dec_active_jobs(self) -> None:
        with self._lock:
            if self._active_jobs > 0:
                self._active_jobs -= 1

    def _calculate_percentile(self, sorted_vals: list[float], percentile: float) -> float:
        if not sorted_vals:
            return 0.0
        k = (len(sorted_vals) - 1) * percentile
        f = int(k)
        c = f + 1
        if c < len(sorted_vals):
            return round(sorted_vals[f] + (k - f) * (sorted_vals[c] - sorted_vals[f]), 2)
        return round(sorted_vals[f], 2)

    def get_metrics_summary(self) -> dict[str, Any]:
        with self._lock:
            durations = list(self._generation_durations)
            http = list(self._http_ms)
            summary = {
                "http_status_counts": dict(self._http_counts),
                "http_exceptions": self._http_exceptions,
                "uptime_seconds": round(time.time() - self._start_time, 1),
                "total_requests": self._total_requests,
                "successful_generations": self._successful_generations,
                "failed_generations": self._failed_generations,
                "active_jobs": self._active_jobs,
                "expired_jobs": self._expired_jobs,
                "provider_rate_limits": self._provider_rate_limits,
                "provider_timeouts": self._provider_timeouts,
                "provider_fallbacks": self._provider_fallbacks,
                "fallbacks_total": self._provider_fallbacks,
                "fallbacks_by_transition": dict(self._fallbacks_by_transition),
                "validation_failures": self._validation_failures,
                "retries_total": self._retries_total,
            }

        # Sort snapshots after releasing the writer lock.
        for samples, key, count_key in (
            (durations, "generation_latency_seconds", "latency_samples"),
            (http, "http_latency_ms", "http_latency_samples"),
        ):
            samples.sort()
            summary[count_key] = len(samples)
            summary[key] = {
                "avg": round(sum(samples) / len(samples), 2) if samples else 0.0,
                "p50": self._calculate_percentile(samples, 0.50),
                "p95": self._calculate_percentile(samples, 0.95),
                "p99": self._calculate_percentile(samples, 0.99),
                "min": round(samples[0], 2) if samples else 0.0,
                "max": round(samples[-1], 2) if samples else 0.0,
            }
        return summary

    def prometheus_text(self) -> str:
        """Export fixed labels only. Scraping never queries the jobs database."""
        data = self.get_metrics_summary()
        lines = ["# TYPE trip_http_requests_total counter"]
        for group in ("1xx", "2xx", "3xx", "4xx", "5xx", "incomplete"):
            count = data["http_status_counts"].get(group, 0)
            lines.append(f'trip_http_requests_total{{status_class="{group}"}} {count}')
        for key in ("http_exceptions", "successful_generations", "failed_generations"):
            lines.extend([f"# TYPE trip_{key}_total counter", f"trip_{key}_total {data[key]}"])
        lines.extend(["# TYPE trip_active_jobs gauge", f"trip_active_jobs {data['active_jobs']}"])
        lines.append("# TYPE trip_http_latency_milliseconds gauge")
        for stat in ("p50", "p95", "p99"):
            value = data["http_latency_ms"][stat]
            lines.append(f'trip_http_latency_milliseconds{{stat="{stat}"}} {value}')
        return "\n".join(lines) + "\n"

    def reset(self) -> None:
        with self._lock:
            self._total_requests = 0
            self._successful_generations = 0
            self._failed_generations = 0
            self._provider_rate_limits = 0
            self._provider_timeouts = 0
            self._provider_fallbacks = 0
            self._fallbacks_by_transition = {}
            self._validation_failures = 0
            self._retries_total = 0
            self._expired_jobs = 0
            self._active_jobs = 0
            self._generation_durations.clear()
            self._http_ms.clear()
            self._http_counts.clear()
            self._http_exceptions = 0
            self._start_time = time.time()


# Global shared metrics registry instance
metrics = MetricsRegistry()


class HTTPMetricsMiddleware:
    """Measure through final HTTP body delivery. Never retain paths or payloads."""

    def __init__(self, app: ASGIApp, registry: MetricsRegistry) -> None:
        self.app = app
        self.registry = registry

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http" or scope["path"] == "/api/metrics":
            await self.app(scope, receive, send)
            return

        start = time.perf_counter()
        status = 0
        end = None
        failed = False

        async def observe(message: Message) -> None:
            nonlocal status, end
            await send(message)
            if message["type"] == "http.response.start":
                status = message["status"]
            elif message["type"] == "http.response.body" and not message.get("more_body"):
                end = time.perf_counter()

        try:
            await self.app(scope, receive, observe)
        except Exception:
            failed = True
            raise
        finally:
            if end is None:
                end = time.perf_counter()
                status = 500 if failed and not status else 0
            self.registry.record_http(status, (end - start) * 1000, failed)
