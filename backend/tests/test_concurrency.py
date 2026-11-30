"""Regression test for a bug found on 2026-11-29 while testing the map in a browser.

FastAPI resolves the repository dependency (which opens the SQLite connection) in one worker
thread, and may run the endpoint in another. SQLite's default same-thread check then raised
`ProgrammingError`, and parallel requests intermittently returned HTTP 500.

FastAPI's TestClient happens to keep both in the same thread, so this test recreates the real
condition directly: open in one thread, use in another.
"""

from concurrent.futures import ThreadPoolExecutor

from app.data.repository import SqliteRepository


def test_connection_opened_in_one_thread_works_in_another(db_path):
    with ThreadPoolExecutor(max_workers=1) as opener:
        context = opener.submit(lambda: SqliteRepository.open(db_path)).result()
        repo = opener.submit(context.__enter__).result()  # connection created in this thread
    try:
        with ThreadPoolExecutor(max_workers=1) as worker:  # ...and used in a different one
            row = worker.submit(repo.get, "star:sol").result()
        assert row["name"] == "Sun"
    finally:
        context.__exit__(None, None, None)
