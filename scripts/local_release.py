"""Disposable, loopback-only Trip Planner releases. Requires Docker and Python 3.10+."""

import argparse
import json
import subprocess
import time
from urllib.request import ProxyHandler, build_opener

NAME = "trip-planner-lab"
BACKUP = NAME + "-previous"
LABEL = "trip-planner.local-lab"
URL = "http://127.0.0.1:18080"
http = build_opener(ProxyHandler({}))


def docker(*args):
    return subprocess.run(
        ["docker", *args], check=True, text=True, stdout=subprocess.PIPE
    ).stdout.strip()


def owned(name):
    names = docker("ps", "-a", "--format", "{{.Names}}").splitlines()
    if name not in names:
        return False
    labels = json.loads(
        docker("inspect", "--type", "container", "-f", "{{json .Config.Labels}}", name)
    )
    if (labels or {}).get(LABEL) != "1":
        raise RuntimeError(f"Refusing to modify unrelated container {name}")
    return True


def ready():
    for _ in range(45):
        if docker("inspect", "-f", "{{.State.Running}}", NAME) != "true":
            break
        try:
            with http.open(URL + "/api/health", timeout=2) as response:
                if json.load(response).get("status") == "ok":
                    with http.open(URL, timeout=3) as page:
                        if b"<html" in page.read(4096).lower():
                            print("API and dashboard ready at", URL)
                            return
        except (OSError, ValueError):
            pass
        time.sleep(2)
    raise RuntimeError("Local release failed its health check")


def remove(name):
    if owned(name):
        docker("rm", "-f", name)


def rollback():
    if not owned(BACKUP):
        raise RuntimeError("No previous lab release")
    remove(NAME)
    docker("rename", BACKUP, NAME)
    docker("start", NAME)
    ready()
    print("Previous release restored")


def deploy(image):
    image_id = docker("image", "inspect", "-f", "{{.Id}}", image)
    previous = owned(NAME)
    if previous:
        ready()
        remove(BACKUP)
        docker("stop", NAME)
        docker("rename", NAME, BACKUP)
    elif owned(BACKUP):
        raise RuntimeError("Run rollback to recover the previous release first")
    try:
        docker(
            "run",
            "-d",
            "--name",
            NAME,
            "--label",
            LABEL + "=1",
            "-p",
            "127.0.0.1:18080:8000",
            "-e",
            "PORT=8000",
            image_id,
        )
        ready()
    except (RuntimeError, subprocess.CalledProcessError, KeyboardInterrupt):
        if previous:
            rollback()
        else:
            remove(NAME)
        raise


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="action", required=True)
    commands.add_parser("deploy").add_argument("image")
    commands.add_parser("rollback")
    commands.add_parser("clean")
    args = parser.parse_args()
    if args.action == "deploy":
        deploy(args.image)
    elif args.action == "rollback":
        rollback()
    else:
        remove(NAME)
        remove(BACKUP)
