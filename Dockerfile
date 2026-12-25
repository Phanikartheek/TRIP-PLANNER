FROM python:3.11-slim

WORKDIR /app
ENV PYTHONUNBUFFERED=1 PYTHONPATH=/app/backend/src

RUN apt-get update && apt-get install -y --no-install-recommends curl \
    && rm -rf /var/lib/apt/lists/*

# Reuse dependencies across backend and frontend edits.
COPY pyproject.toml ./
RUN python -c "import tomllib; print(*tomllib.load(open('pyproject.toml','rb'))['project']['dependencies'], sep=chr(10))" > /tmp/runtime.txt \
    && python -m pip install --no-cache-dir -r /tmp/runtime.txt \
    && rm /tmp/runtime.txt

COPY backend/src/ ./backend/src/
RUN python -m pip install --no-cache-dir --no-deps -e . && python -m pip check
COPY frontend/ ./frontend/
COPY run.py ./

EXPOSE 8000
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 \
  CMD curl -fsS http://127.0.0.1:${PORT:-8000}/api/health || exit 1

CMD ["python", "-m", "trip_planner.api.app"]
