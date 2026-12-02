"""Local filesystem storage for metadata-only study history."""

from __future__ import annotations

import json
import logging
import os
import tempfile
import threading
from collections.abc import Callable
from pathlib import Path

from server.config import get_settings
from server.errors import ApiError, ErrorCode
from server.folder_picker import FolderPickerError
from server.models import StudyHistoryDocument, StudyHistoryRecord

logger = logging.getLogger(__name__)

HISTORY_FILE_NAME = "study-history.json"
# 폴더 선택 창은 한 번에 하나만 띄우고, 위치를 바꾸는 동안 다른 변경 요청을 막는다
_location_lock = threading.Lock()


def _location_file() -> Path:
    """화면에서 고른 저장 폴더를 기억하는 파일. 기록 파일 위치와 무관하게 늘 같은 곳에 둔다."""
    return Path.home() / ".ai-code-tutor" / "history-location.json"


def _chosen_path() -> Path | None:
    try:
        directory = json.loads(_location_file().read_text(encoding="utf-8")).get("directory")
    except FileNotFoundError:
        return None
    except (OSError, ValueError, AttributeError):
        logger.warning("Ignoring an unreadable study history location file")
        return None
    if not isinstance(directory, str) or not directory:
        return None
    return Path(directory) / HISTORY_FILE_NAME


def _configured_path() -> Path | None:
    """화면에서 바꾼 저장 폴더가 STUDY_HISTORY_PATH·기본 경로보다 우선한다."""
    default_path = get_settings().study_history_path
    if default_path is None:  # 배포 환경은 파일 저장을 쓰지 않는다
        return None
    return _chosen_path() or default_path


def _path_label(path: Path | None) -> str | None:
    return str(path) if path is not None else None


def _write_json_atomic(path: Path, data: dict) -> None:
    """임시 파일에 다 쓴 뒤 바꿔치기해, 쓰다 실패해도 기존 파일이 깨지지 않게 한다."""
    temporary_path: Path | None = None
    try:
        path.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
        descriptor, temporary_name = tempfile.mkstemp(
            prefix=f".{path.stem}-", suffix=".tmp", dir=path.parent
        )
        temporary_path = Path(temporary_name)
        with os.fdopen(descriptor, "w", encoding="utf-8") as stream:
            json.dump(data, stream, ensure_ascii=False, indent=2)
            stream.flush()
            os.fsync(stream.fileno())
        os.chmod(temporary_path, 0o600)
        os.replace(temporary_path, path)
    finally:
        if temporary_path is not None:
            try:
                temporary_path.unlink(missing_ok=True)
            except OSError:
                logger.warning("Could not remove a temporary file")


def _read_document(path: Path) -> StudyHistoryDocument:
    if not path.exists():
        return StudyHistoryDocument()
    return StudyHistoryDocument.model_validate_json(path.read_text(encoding="utf-8"))


def read_history() -> dict:
    path = _configured_path()
    if path is None:
        return {"available": False, "path": None, "records": []}
    try:
        document = _read_document(path)
    except (OSError, ValueError) as exc:
        logger.exception("Could not read local study history")
        raise ApiError(500, ErrorCode.INTERNAL, "학습 기록 파일을 읽지 못했어요.") from exc
    return {
        "available": True,
        "path": _path_label(path),
        "records": [record.model_dump(mode="json", by_alias=True) for record in document.records],
    }


def write_history(document: StudyHistoryDocument) -> dict:
    path = _configured_path()
    if path is None:
        return {"available": False, "path": None, "records": []}
    try:
        _write_json_atomic(path, document.model_dump(mode="json", by_alias=True))
    except OSError as exc:
        logger.exception("Could not write local study history")
        raise ApiError(500, ErrorCode.INTERNAL, "학습 기록 파일에 저장하지 못했어요.") from exc
    return read_history()


def upsert_history_record(record: StudyHistoryRecord) -> dict:
    """한 세션씩 저장해 전체 기록의 크기와 무관하게 업데이트한다."""
    current = read_history()
    if not current["available"]:
        return current
    records = [StudyHistoryRecord.model_validate(item) for item in current["records"]]
    records = [item for item in records if item.id != record.id]
    records.append(record)
    records.sort(key=lambda item: item.started_at, reverse=True)
    return write_history(StudyHistoryDocument(records=records[:100]))


def remove_history() -> dict:
    path = _configured_path()
    if path is None:
        return {"available": False, "path": None, "records": []}
    try:
        path.unlink(missing_ok=True)
    except OSError as exc:
        logger.exception("Could not delete local study history")
        raise ApiError(500, ErrorCode.INTERNAL, "학습 기록 파일을 삭제하지 못했어요.") from exc
    return {"available": True, "path": _path_label(path), "records": []}


def change_history_location(choose_directory: Callable[[Path], Path | None]) -> dict:
    """폴더 선택 창으로 저장 폴더를 바꾼다.

    - 고른 폴더에 기록 파일이 없으면 지금 기록을 그 폴더로 옮긴다(moved).
      새 파일을 다 쓴 뒤에 이전 파일을 지운다.
    - 이미 기록 파일이 있으면 그 파일을 그대로 쓰고(adopted), 이전 폴더의 파일은 건드리지 않는다.
    """
    current = _configured_path()
    if current is None:
        raise ApiError(
            400, ErrorCode.INPUT_INVALID, "저장 위치는 로컬에서 실행할 때만 바꿀 수 있어요."
        )
    if not _location_lock.acquire(blocking=False):
        raise ApiError(409, ErrorCode.INPUT_INVALID, "폴더 선택 창이 이미 열려 있어요.")
    try:
        try:
            directory = choose_directory(current.parent)
        except FolderPickerError as exc:
            logger.warning("Could not open the folder picker: %s", exc)
            raise ApiError(500, ErrorCode.INTERNAL, "폴더 선택 창을 열지 못했어요.") from exc
        if directory is None:
            return {**read_history(), "outcome": "cancelled"}

        target = directory.expanduser().resolve() / HISTORY_FILE_NAME
        if target == current.resolve():
            return {**read_history(), "outcome": "unchanged"}

        if target.exists():
            try:
                _read_document(target)
            except (OSError, ValueError) as exc:
                message = f"선택한 폴더의 {HISTORY_FILE_NAME}을 학습 기록으로 읽을 수 없어요."
                raise ApiError(400, ErrorCode.INPUT_INVALID, message) from exc
            outcome = "adopted"
        else:
            try:
                document = _read_document(current)
            except (OSError, ValueError) as exc:
                logger.exception("Could not read local study history before moving it")
                message = "지금 학습 기록 파일을 읽지 못해 옮기지 않았어요."
                raise ApiError(500, ErrorCode.INTERNAL, message) from exc
            try:
                _write_json_atomic(target, document.model_dump(mode="json", by_alias=True))
            except OSError as exc:
                logger.warning("Could not write study history to the chosen folder: %s", exc)
                message = "선택한 폴더에 저장할 수 없어요. 쓰기 권한을 확인해 주세요."
                raise ApiError(400, ErrorCode.INPUT_INVALID, message) from exc
            outcome = "moved"

        try:
            _write_json_atomic(_location_file(), {"directory": str(target.parent)})
        except OSError as exc:
            logger.exception("Could not save the study history location")
            raise ApiError(500, ErrorCode.INTERNAL, "바꾼 저장 위치를 기억하지 못했어요.") from exc

        if outcome == "moved":
            try:
                current.unlink(missing_ok=True)
            except OSError:
                logger.warning("Could not remove the previous study history file")
        return {**read_history(), "outcome": outcome}
    finally:
        _location_lock.release()
