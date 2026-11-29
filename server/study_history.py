"""Local filesystem storage for metadata-only study history."""

from __future__ import annotations

import json
import logging
import os
import tempfile
from pathlib import Path

from server.config import get_settings
from server.errors import ApiError, ErrorCode
from server.models import StudyHistoryDocument, StudyHistoryRecord

logger = logging.getLogger(__name__)


def _configured_path() -> Path | None:
    return get_settings().study_history_path


def _path_label(path: Path | None) -> str | None:
    return str(path) if path is not None else None


def read_history() -> dict:
    path = _configured_path()
    if path is None:
        return {"available": False, "path": None, "records": []}
    if not path.exists():
        return {"available": True, "path": _path_label(path), "records": []}
    try:
        document = StudyHistoryDocument.model_validate_json(path.read_text(encoding="utf-8"))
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
    temporary_path: Path | None = None
    try:
        path.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
        descriptor, temporary_name = tempfile.mkstemp(prefix=".study-history-", suffix=".tmp", dir=path.parent)
        temporary_path = Path(temporary_name)
        with os.fdopen(descriptor, "w", encoding="utf-8") as stream:
            json.dump(document.model_dump(mode="json", by_alias=True), stream, ensure_ascii=False, indent=2)
            stream.flush()
            os.fsync(stream.fileno())
        os.chmod(temporary_path, 0o600)
        os.replace(temporary_path, path)
    except OSError as exc:
        logger.exception("Could not write local study history")
        raise ApiError(500, ErrorCode.INTERNAL, "학습 기록 파일에 저장하지 못했어요.") from exc
    finally:
        if temporary_path is not None:
            try:
                temporary_path.unlink(missing_ok=True)
            except OSError:
                logger.warning("Could not remove a temporary study history file")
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
