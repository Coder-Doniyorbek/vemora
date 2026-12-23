import pytest

from app.core.config import settings
from app.storage.backends import DatabaseStorage, get_storage


@pytest.fixture
def db_storage(monkeypatch):
    monkeypatch.setattr(settings, "STORAGE_BACKEND", "db")
    get_storage.cache_clear()
    yield
    get_storage.cache_clear()


def test_put_open_replace_delete():
    st = DatabaseStorage()
    assert st.healthy()
    st.put("a/b", b"\x00one", "application/octet-stream")
    st.put("a/b", b"two", "application/octet-stream")
    assert st.open("a/b").read() == b"two"
    st.delete("a/b")
    st.delete("a/b")  # deleting twice is fine
    with pytest.raises(FileNotFoundError):
        st.open("a/b")


def test_customer_upload_and_download_through_the_database(db_storage, customer, customer2):
    _, api = customer
    r = api.post("/api/v1/files", files={"file": ("brief.txt", b"my task, line one", "text/plain")}, data={"purpose": "ORDER_INPUT"})
    assert r.status_code == 201, r.text
    assert isinstance(get_storage(), DatabaseStorage)
    link = api.get(f"/api/v1/files/{r.json()['id']}/link")
    assert link.status_code == 200, link.text
    assert customer2[1].get(f"/api/v1/files/{r.json()['id']}/link").status_code in (403, 404)
    assert api.get(link.json()["url"]).content == b"my task, line one"
