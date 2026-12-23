#!/bin/sh
set -e

# MySQL may still be starting (e.g. after `docker compose restart`); retry migrations briefly.
attempt=1
max_attempts=30
while true; do
    if alembic upgrade head; then
        break
    fi
    if [ "$attempt" -ge "$max_attempts" ]; then
        echo "alembic upgrade head failed after ${max_attempts} attempts" >&2
        exit 1
    fi
    echo "alembic upgrade head failed (attempt ${attempt}/${max_attempts}), retrying in 2s..." >&2
    attempt=$((attempt + 1))
    sleep 2
done

exec uvicorn app.main:app --host 0.0.0.0 --port 8000 --proxy-headers --forwarded-allow-ips "*"
