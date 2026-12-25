# Trip Planner local release drill

Use Docker Desktop with Linux containers and Python 3.10+ on Windows. Run PowerShell at the repository root. Check the current Docker context points to your laptop. No AWS account, cloud credentials or provider keys are needed. Building downloads dependencies. Live AI generation needs a configured provider and is outside this lab.

This disposable lab binds only to 127.0.0.1 on port 18080. It has brief downtime during updates. Each container has separate temporary local data. Use synthetic trips only. The next update discards the oldest backup. Cleanup deletes both lab containers and their data.

## Start

```powershell
docker context show
docker build -t trip-planner:lab-v1 .
python scripts/local_release.py deploy trip-planner:lab-v1
Invoke-RestMethod http://127.0.0.1:18080/api/health
Start-Process http://127.0.0.1:18080/
```

Expect status `ok` and a working dashboard. After a code change, build a second version and practice returning to the first one.

```powershell
docker build -t trip-planner:lab-v2 .
python scripts/local_release.py deploy trip-planner:lab-v2
python scripts/local_release.py rollback
```

A failed replacement triggers automatic restoration and a nonzero exit. The first deployment has no previous version. CI deliberately starts a broken container and checks the original container ID and health after recovery. If port 18080 is occupied, free it before starting. Inspect logs with `docker logs trip-planner-lab`. Keep private data out of screenshots.

## Cleanup

```powershell
python scripts/local_release.py clean
docker image rm trip-planner:lab-v1 trip-planner:lab-v2
```
