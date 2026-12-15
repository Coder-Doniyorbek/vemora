"""Daily off-site database backup: pg_dump, then upload to the owner's Google Drive with rclone."""

from __future__ import annotations

import os
import subprocess
import tempfile
from pathlib import Path

from sqlalchemy.engine import make_url

from app.core.config import settings
from app.core.db import utcnow
from app.core.logging import get_logger

log = get_logger("backup")
PREFIX = "vemora-"


class BackupError(RuntimeError):
    pass


def configured() -> bool:
    return bool(settings.GDRIVE_TOKEN)


def _run(cmd: list[str], env: dict[str, str]) -> None:
    # secrets travel only in the environment: arguments are visible in the process list and in errors
    try:
        r = subprocess.run(cmd, env={**os.environ, **env}, capture_output=True, text=True, timeout=380)
    except (OSError, subprocess.TimeoutExpired) as exc:
        raise BackupError(f"{cmd[0]} could not finish: {type(exc).__name__}") from None
    if r.returncode != 0:
        raise BackupError(f"{cmd[0]} failed ({r.returncode}): {r.stderr.strip()[-400:]}")


def dump_database(target: Path) -> None:
    url = make_url(settings.DATABASE_URL)
    _run(["pg_dump", "-Fc", "-Z", "6", "--no-owner", "-f", str(target)],
         {"PGHOST": url.host or "", "PGPORT": str(url.port or 5432), "PGUSER": url.username or "", "PGPASSWORD": url.password or "", "PGDATABASE": url.database or ""})
    if target.stat().st_size == 0:
        raise BackupError("pg_dump wrote an empty file")


def _rclone(*args: str) -> None:
    _run(["rclone", *args, "--config", os.devnull, "--retries", "3"],
         {"RCLONE_CONFIG_GDRIVE_TYPE": "drive", "RCLONE_CONFIG_GDRIVE_SCOPE": "drive.file", "RCLONE_CONFIG_GDRIVE_TOKEN": settings.GDRIVE_TOKEN})


def run_backup() -> str:
    """Returns the uploaded file name. Old copies are removed only after the new one is safely uploaded."""
    if not configured():
        raise BackupError("GDRIVE_TOKEN is not set")
    name = f"{PREFIX}{utcnow():%Y%m%dT%H%M%SZ}.dump"
    folder = f"gdrive:{settings.GDRIVE_FOLDER}"
    with tempfile.TemporaryDirectory(prefix="vemora-backup-") as tmp:
        path = Path(tmp) / name
        dump_database(path)
        size = path.stat().st_size
        _rclone("copyto", str(path), f"{folder}/{name}")
    _rclone("delete", folder, "--include", f"{PREFIX}*.dump", "--min-age", f"{settings.BACKUP_RETENTION_DAYS}d")
    log.info("backup uploaded: %s (%s bytes)", name, size)
    return name
