"""Off-site backup: the dump is real, the upload is faked."""

import shutil
import subprocess

import pytest
from sqlalchemy import text

from app.core.config import settings
from app.services import backup
from app.tasks.jobs import backup_database


@pytest.fixture
def calls(monkeypatch):
    seen = []
    monkeypatch.setattr(settings, "GDRIVE_TOKEN", '{"access_token":"secret-token"}')
    monkeypatch.setattr(backup, "dump_database", lambda target: target.write_bytes(b"PGDMP"))
    monkeypatch.setattr(backup, "_run", lambda cmd, env: seen.append((cmd, env)))
    return seen


def test_upload_then_cleanup(calls):
    name = backup.run_backup()
    (upload, env), (cleanup, _) = calls
    assert upload[1] == "copyto" and upload[3] == f"gdrive:{settings.GDRIVE_FOLDER}/{name}"
    assert cleanup[1] == "delete" and "14d" in cleanup and "vemora-*.dump" in cleanup
    assert "secret-token" in env["RCLONE_CONFIG_GDRIVE_TOKEN"]
    assert not any("secret-token" in a for cmd, _ in calls for a in cmd)


def test_failed_upload_keeps_old_copies_and_tells_staff(calls, monkeypatch, db):
    def fail(cmd, env):
        calls.append((cmd, env))
        raise backup.BackupError("rclone failed (1): no network")

    monkeypatch.setattr(backup, "_run", fail)
    with pytest.raises(backup.BackupError):
        backup_database()
    assert [c[0][1] for c in calls] == ["copyto"]
    assert db.execute(text("SELECT count(*) FROM notifications WHERE event_type='backup.failed'")).scalar() == 1


def test_skipped_without_token(monkeypatch):
    monkeypatch.setattr(settings, "GDRIVE_TOKEN", "")
    assert backup_database() == "not configured"


@pytest.mark.skipif(not shutil.which("pg_dump"), reason="pg_dump is not installed")
def test_dump_is_restorable(tmp_path):
    f = tmp_path / "x.dump"
    backup.dump_database(f)
    listing = subprocess.run(["pg_restore", "--list", str(f)], capture_output=True, text=True, check=True).stdout
    assert "TABLE DATA public orders" in listing and "TABLE DATA public payments" in listing
