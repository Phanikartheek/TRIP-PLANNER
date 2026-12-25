"""Check the real scrape and Grafana's provisioned data source with synthetic traffic."""
import json
import time
from urllib.parse import urlencode
from urllib.request import ProxyHandler, build_opener

client = build_opener(ProxyHandler({}))
grafana = "http://127.0.0.1:13000/api"


def get(url):
    with client.open(url, timeout=4) as response:
        return json.load(response)


def query(expr):
    url = grafana + "/datasources/proxy/uid/trip-prom/api/v1/query?"
    return get(url + urlencode({"query": expr}))["data"]["result"]


def verify():
    if get("http://127.0.0.1:18081/api/health")["status"] != "ok":
        return False
    dashboard = get(grafana + "/dashboards/uid/trip-overview")["dashboard"]
    panels = dashboard["panels"]
    if len(panels) != 6:
        return False
    for panel in panels:
        for target in panel["targets"]:
            query(target["expr"])
    up = query('up{job="trip-planner"}')
    hits = query('trip_http_requests_total{status_class="2xx"}')
    return up and hits and float(up[0]["value"][1]) == 1 and float(hits[0]["value"][1]) > 0


if __name__ == "__main__":
    for _ in range(45):
        try:
            if verify():
                print("Dashboard, six queries, target health and HTTP traffic verified")
                break
        except (OSError, ValueError, KeyError) as exc:
            print(type(exc).__name__, str(exc)[:90])
        time.sleep(2)
    else:
        raise SystemExit("Monitoring did not become ready")
