# syntax=docker/dockerfile:1.7
# ---- build stage: compile wheels -------------------------------------------------
FROM python:3.13-slim AS build
ENV PIP_NO_CACHE_DIR=1 PIP_DISABLE_PIP_VERSION_CHECK=1
WORKDIR /build
COPY requirements.txt .
RUN pip wheel --wheel-dir /wheels -r requirements.txt

# ---- runtime stage ---------------------------------------------------------------
FROM python:3.13-slim AS runtime
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 PIP_NO_CACHE_DIR=1 APP_ENV=production
RUN apt-get update && apt-get install -y --no-install-recommends libmagic1 curl fonts-dejavu-core postgresql-client rclone \
    && rm -rf /var/lib/apt/lists/* \
    && groupadd --system --gid 10001 vimora && useradd --system --uid 10001 --gid vimora --home /app --shell /usr/sbin/nologin vimora
WORKDIR /app
COPY --from=build /wheels /wheels
RUN pip install --no-index --find-links=/wheels /wheels/* && rm -rf /wheels
COPY --chown=vimora:vimora alembic.ini ./
COPY --chown=vimora:vimora migrations ./migrations
COPY --chown=vimora:vimora app ./app
COPY --chown=vimora:vimora --chmod=755 entrypoint.sh ./entrypoint.sh
RUN mkdir -p /data/storage /app/var && chown -R vimora:vimora /data /app/var
USER vimora
EXPOSE 8000
# Only the API role serves HTTP; worker and beat containers report healthy here.
HEALTHCHECK --interval=30s --timeout=5s --start-period=40s --retries=3 CMD [ "${ROLE:-api}" != "api" ] || curl -fsS "http://127.0.0.1:${PORT:-8000}/api/v1/health/ready" || exit 1
# Proxy headers are trusted only from the internal reverse proxy network.
# The role (api / worker / beat) is chosen with the ROLE variable; see entrypoint.sh.
CMD ["/app/entrypoint.sh"]
