#!/usr/bin/env bash
set -euo pipefail
export OC_SETUP_TOKEN="$(openssl rand -hex 32)"
export OC_SMOKE_PASSWORD="$(openssl rand -hex 32)"
export OC_PORT=13910 OC_INSECURE_HTTP=1
# This project name and its volume are unique to this one test.
export COMPOSE_PROJECT_NAME="ocsmoke$(openssl rand -hex 8)"
export OC_IMAGE="opencourse:smoke"
unset DATABASE_URL
trap 'docker compose down -v' EXIT
docker compose up -d --no-build --wait --wait-timeout 90
python3 deploy/check.py setup
docker compose exec -T opencourse python3 /app/backup.py backup /data/opencourse.db /data/probe.db
docker compose up -d --force-recreate --no-build --wait --wait-timeout 90
python3 deploy/check.py login
docker compose exec -T opencourse python3 /app/backup.py restore /data/probe.db /tmp/restored.db
