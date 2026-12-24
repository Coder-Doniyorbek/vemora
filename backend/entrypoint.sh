#!/bin/sh
# Starts one backend role. Hosting panels that cannot override the start command
# (one Dockerfile, several services) pick the role with the ROLE variable:
#   ROLE=api     FastAPI (default). RUN_MIGRATIONS=1 applies Alembic migrations first.
#   ROLE=worker  Celery worker with the beat scheduler embedded (one container for both).
#   ROLE=beat    Celery beat only.
# docker-compose files that pass their own `command:` bypass this script entirely.
set -e

case "${ROLE:-api}" in
  worker)
    exec celery -A app.tasks.celery_app worker -B -Q default,ai \
      -c "${WORKER_CONCURRENCY:-2}" --loglevel=INFO --max-tasks-per-child 200 \
      --schedule /tmp/celerybeat-schedule
    ;;
  beat)
    exec celery -A app.tasks.celery_app beat --loglevel=INFO --schedule /tmp/celerybeat-schedule
    ;;
  api)
    if [ "${RUN_MIGRATIONS:-0}" = "1" ]; then
      alembic upgrade head
    fi
    if [ -n "${TELEGRAM_BOT_TOKEN:-}" ]; then
      # keep the bot pointed at this server; a failure is logged but never blocks the start
      python -m app.cli telegram-webhook || true
    fi
    exec uvicorn app.main:app --host 0.0.0.0 --port "${PORT:-8000}" \
      --workers "${WEB_CONCURRENCY:-3}" --proxy-headers --forwarded-allow-ips "*" --no-server-header
    ;;
  *)
    echo "Unknown ROLE '${ROLE}'. Use api, worker or beat." >&2
    exit 64
    ;;
esac
