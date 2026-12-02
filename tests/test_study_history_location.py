"""학습 기록 저장 폴더 변경(PUT /api/study-history/location).

실제 폴더 선택 창은 띄우지 않고, 사용자가 고른 폴더를 돌려주는 가짜 함수로 바꾼다.
HOME도 임시 폴더로 바꿔 실제 ~/.ai-code-tutor 를 건드리지 않는다.
"""

from __future__ import annotations

import json
from collections.abc import Callable
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from server import routes
from server.folder_picker import FolderPickerError

RECORD = {
    "id": "record-1",
    "startedAt": "2026-12-01T10:00:00Z",
    "updatedAt": "2026-12-01T10:30:00Z",
    "language": "python",
    "level": "work",
    "stage": 2,
    "activeSeconds": 120,
    "status": "interrupted",
}


@pytest.fixture
def home(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Path:
    home = tmp_path / "home"
    home.mkdir()
    monkeypatch.setenv("HOME", str(home))
    return home


@pytest.fixture
def original(tmp_path: Path) -> Path:
    return tmp_path / "original" / "study-history.json"


@pytest.fixture
def local_client(make_client: Callable[..., TestClient], home: Path, original: Path) -> TestClient:
    return make_client(STUDY_HISTORY_PATH=str(original))


def pick(monkeypatch: pytest.MonkeyPatch, chosen: Path | None) -> list[Path]:
    """폴더 선택 창 대신 chosen을 고른 것으로 한다. 창이 열린 시작 폴더를 기록한다."""
    opened: list[Path] = []

    def fake(initial: Path) -> Path | None:
        opened.append(initial)
        return chosen

    monkeypatch.setattr(routes, "choose_directory", fake)
    return opened


def save_record(client: TestClient) -> None:
    response = client.put(f"/api/study-history/{RECORD['id']}", json=RECORD)
    assert response.status_code == 200


def test_moves_records_to_empty_folder_and_remembers_it(
    local_client, monkeypatch, tmp_path, original
):
    save_record(local_client)
    chosen = tmp_path / "chosen"
    chosen.mkdir()
    opened = pick(monkeypatch, chosen)

    response = local_client.put("/api/study-history/location")

    assert response.status_code == 200
    body = response.json()
    assert body["outcome"] == "moved"
    assert body["path"] == str((chosen / "study-history.json").resolve())
    assert [record["id"] for record in body["records"]] == ["record-1"]
    assert opened == [original.parent]
    assert not original.exists()
    # 새로 연 요청도 바뀐 폴더를 읽고 쓴다
    assert local_client.get("/api/study-history").json()["path"] == body["path"]
    save_record(local_client)
    saved = json.loads((chosen / "study-history.json").read_text(encoding="utf-8"))
    assert [record["id"] for record in saved["records"]] == ["record-1"]


def test_adopts_existing_history_and_keeps_previous_file(
    local_client, monkeypatch, tmp_path, original
):
    save_record(local_client)
    chosen = tmp_path / "chosen"
    chosen.mkdir()
    other = {**RECORD, "id": "record-2"}
    (chosen / "study-history.json").write_text(
        json.dumps({"version": 1, "records": [other]}), encoding="utf-8"
    )
    pick(monkeypatch, chosen)

    body = local_client.put("/api/study-history/location").json()

    assert body["outcome"] == "adopted"
    assert [record["id"] for record in body["records"]] == ["record-2"]
    assert original.exists()


def test_rejects_folder_with_unreadable_history(local_client, monkeypatch, tmp_path, original):
    save_record(local_client)
    chosen = tmp_path / "chosen"
    chosen.mkdir()
    (chosen / "study-history.json").write_text("not json", encoding="utf-8")
    pick(monkeypatch, chosen)

    response = local_client.put("/api/study-history/location")

    assert response.status_code == 400
    assert response.json()["error"]["code"] == "input_invalid"
    assert local_client.get("/api/study-history").json()["path"] == str(original)


def test_cancel_keeps_current_location(local_client, monkeypatch, original):
    pick(monkeypatch, None)

    body = local_client.put("/api/study-history/location").json()

    assert body["outcome"] == "cancelled"
    assert body["path"] == str(original)


def test_choosing_current_folder_changes_nothing(local_client, monkeypatch, original):
    save_record(local_client)
    pick(monkeypatch, original.parent)

    body = local_client.put("/api/study-history/location").json()

    assert body["outcome"] == "unchanged"
    assert original.exists()


def test_picker_failure_is_reported(local_client, monkeypatch):
    def broken(initial: Path) -> Path | None:
        raise FolderPickerError("no display")

    monkeypatch.setattr(routes, "choose_directory", broken)

    response = local_client.put("/api/study-history/location")

    assert response.status_code == 500
    assert response.json()["error"]["message"] == "폴더 선택 창을 열지 못했어요."


def test_deployment_cannot_change_location(make_client, monkeypatch, home):
    opened = pick(monkeypatch, home)
    client = make_client(VERCEL="1")

    response = client.put("/api/study-history/location")

    assert response.status_code == 400
    assert opened == []
