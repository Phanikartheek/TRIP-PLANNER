#!/usr/bin/env bash
set -euo pipefail
image="trip-planner:${GITHUB_SHA:-local}"
docker build --tag "$image" .
docker image inspect --format 'Image ID {{.Id}} size {{.Size}} bytes' "$image"
# No provider credentials or published host ports.
cid=$(docker run -d --network none -e PORT=8081 "$image")
trap 'docker rm -f "$cid" >/dev/null' EXIT
for attempt in {1..45}; do
  if docker exec "$cid" curl -fsS --max-time 2 http://127.0.0.1:8081/api/health 2>/dev/null |
    python -c 'import json,sys; sys.exit(json.load(sys.stdin).get("status") != "ok")' 2>/dev/null
  then
    docker exec "$cid" curl -fsS --max-time 5 http://127.0.0.1:8081/ |
      grep -i '<html' >/dev/null
    echo "API and frontend passed"
    exit 0
  fi
  if [[ $(docker inspect -f '{{.State.Running}}' "$cid") != true ]]; then break; fi
  sleep 2
done
docker logs --tail 50 "$cid" >&2
exit 1
