"""서버가 실행 중인 PC에 OS 폴더 선택 창을 띄운다.

브라우저는 보안상 사용자가 고른 로컬 폴더의 실제 경로를 알려주지 않는다. 학습 기록 파일은
로컬 서버가 쓰므로, 경로도 서버가 직접 OS 창을 띄워 받는다. 창은 별도 프로세스로 띄운다
(macOS에서 GUI는 메인 스레드에서만 돌 수 있는데, 요청은 워커 스레드에서 처리된다).
"""

from __future__ import annotations

import subprocess
import sys
from pathlib import Path

PROMPT = "학습 기록을 저장할 폴더를 선택하세요"
# 사용자가 폴더를 고르는 동안 요청이 기다린다. 창을 잊고 둔 경우만 끊는다.
TIMEOUT_SECONDS = 600

# macOS 기본 창. 경로·문구는 argv로 넘겨 AppleScript 문자열에 끼워 넣지 않는다.
_MAC_SCRIPT = (
    "on run argv",
    "activate",
    "return POSIX path of (choose folder with prompt (item 2 of argv)"
    " default location (POSIX file (item 1 of argv)))",
    "end run",
)
# macOS에서 사용자가 취소하면 osascript가 이 오류 번호로 끝난다
_MAC_CANCELLED = "-128"

# 그 외 OS는 Python에 포함된 tkinter 창을 쓴다. 취소하면 빈 문자열을 출력한다.
_TK_SCRIPT = """
import sys, tkinter
from tkinter import filedialog
root = tkinter.Tk()
root.withdraw()
root.attributes("-topmost", True)
print(filedialog.askdirectory(initialdir=sys.argv[1], title=sys.argv[2], mustexist=True) or "")
"""


class FolderPickerError(Exception):
    """폴더 선택 창을 띄우지 못했다(화면 없는 서버, tkinter 없음, 시간 초과 등)."""


def choose_directory(initial: Path) -> Path | None:
    """폴더를 고르게 하고 그 경로를 돌려준다. 사용자가 취소하면 None."""
    start = str(initial if initial.is_dir() else Path.home())
    if sys.platform == "darwin":
        script_args = [arg for line in _MAC_SCRIPT for arg in ("-e", line)]
        command = ["osascript", *script_args, start, PROMPT]
    else:
        command = [sys.executable, "-I", "-c", _TK_SCRIPT, start, PROMPT]
    try:
        result = subprocess.run(
            command, capture_output=True, text=True, timeout=TIMEOUT_SECONDS, check=False
        )
    except (OSError, subprocess.TimeoutExpired) as exc:
        raise FolderPickerError(str(exc)) from exc
    if result.returncode != 0:
        if sys.platform == "darwin" and _MAC_CANCELLED in result.stderr:
            return None
        raise FolderPickerError(result.stderr.strip() or f"exit code {result.returncode}")
    chosen = result.stdout.strip()
    return Path(chosen) if chosen else None
