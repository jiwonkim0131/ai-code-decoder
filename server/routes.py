"""`/api/*` 라우트. 요청·응답 모양(계약)을 먼저 고정하고, 구현은 BE-04~08에서 채운다.

코드를 받는 엔드포인트는 LLM을 부르기 전에 `check_code`(허용 언어·비밀값·정적 분석)를 거친다.
"""

from __future__ import annotations

from fastapi import APIRouter

from server.agents.analyst import run_analyst
from server.agents.coach import (
    run_constraints,
    run_feedback,
    run_model_answer,
    run_scenario,
    run_summary,
)
from server.agents.guard import agent_call
from server.agents.judge import run_judge
from server.errors import ApiError, ErrorCode
from server.folder_picker import choose_directory
from server.intake import CheckedCode, check_code
from server.models import (
    AnalyzeRequest,
    AnalyzeResponse,
    Constraint,
    ConstraintsRequest,
    ConstraintsResponse,
    ErrorResponse,
    FeedbackRequest,
    FeedbackResponse,
    JudgeRequest,
    ModelAnswerRequest,
    ModelAnswerResponse,
    ScanRequest,
    ScanResponse,
    ScenarioRequest,
    ScenarioResponse,
    StudyHistoryDocument,
    StudyHistoryLocationResponse,
    StudyHistoryRecord,
    StudyHistoryResponse,
    SummaryRequest,
    SummaryResponse,
    Verdict,
)
from server.secrets import scan_secrets
from server.study_history import (
    change_history_location,
    read_history,
    remove_history,
    upsert_history_record,
    write_history,
)

ERROR_RESPONSES = {
    400: {"model": ErrorResponse, "description": "입력 오류"},
    413: {"model": ErrorResponse, "description": "요청 본문이 너무 큼"},
    429: {"model": ErrorResponse, "description": "호출 한도"},
    502: {"model": ErrorResponse, "description": "LLM 장애 또는 분석 실패"},
    503: {"model": ErrorResponse, "description": "LLM 설정 없음"},
}

router = APIRouter(prefix="/api", responses=ERROR_RESPONSES)


def _check_constraint(constraint: Constraint, checked: CheckedCode) -> None:
    """제약은 FE가 analyze 응답에서 받아 다시 보낸 값이라, 이 코드의 줄을 가리키는지 다시 본다."""
    if any(line > checked.facts.line_count for line in constraint.lines):
        raise ApiError(
            400,
            ErrorCode.INPUT_INVALID,
            f"제약이 코드 범위를 벗어났어요(코드 {checked.facts.line_count}줄).",
            fields=[{"field": "constraint.lines", "reason": "out_of_range"}],
        )


@router.post("/scan", response_model=ScanResponse, tags=["analysis"])
async def scan(req: ScanRequest) -> ScanResponse:
    """비밀값 검사만 한다(LLM 호출 없음). 붙여넣기 직후와 "값 가리기" 뒤 재확인에 쓴다."""
    return ScanResponse(findings=scan_secrets(req.code))


@router.post("/analyze", response_model=AnalyzeResponse, tags=["analysis"])
async def analyze(req: AnalyzeRequest) -> AnalyzeResponse:
    """분석 에이전트를 실행해 단계·결정 지점·조건을 돌려준다."""
    checked = check_code(req.code, req.language)
    outside = [line for line in req.focus_lines if line > checked.facts.line_count]
    if outside:
        raise ApiError(
            400,
            ErrorCode.INPUT_INVALID,
            f"궁금한 줄이 코드 범위를 벗어났어요(코드 {checked.facts.line_count}줄).",
            fields=[{"field": "focusLines", "reason": "out_of_range"}],
        )
    async with agent_call("analyze", checked.facts.line_count) as stats:
        return await run_analyst(req, checked, stats)


@router.post("/judge", response_model=Verdict, tags=["learning"])
async def judge(req: JudgeRequest) -> Verdict:
    """사용자의 답을 변별 조건으로 판정한다. choice가 null이면 설명 모드다."""
    async with agent_call("judge") as stats:
        return await run_judge(req, stats)


@router.post("/constraints", response_model=ConstraintsResponse, tags=["learning"])
async def constraints(req: ConstraintsRequest) -> ConstraintsResponse:
    """설계 응용에서 바꿔 볼 제약을 코드에 맞춰 고른다. 분석이 끝난 뒤 따로 부른다."""
    checked = check_code(req.code)
    async with agent_call("constraints", checked.facts.line_count) as stats:
        return await run_constraints(req, checked, stats)


@router.post("/scenario", response_model=ScenarioResponse, tags=["learning"])
async def scenario(req: ScenarioRequest) -> ScenarioResponse:
    """분석이 고른 제약에 맞는 실패 주입 질문을 만든다."""
    checked = check_code(req.code)
    _check_constraint(req.constraint, checked)
    async with agent_call("scenario", checked.facts.line_count) as stats:
        return await run_scenario(req, checked, stats)


@router.post("/model-answer", response_model=ModelAnswerResponse, tags=["learning"])
async def model_answer(req: ModelAnswerRequest) -> ModelAnswerResponse:
    """실패 주입 질문의 모범 답변을 만든다. 사용자가 보기를 눌렀을 때만 부른다."""
    checked = check_code(req.code)
    _check_constraint(req.constraint, checked)
    async with agent_call("model_answer", checked.facts.line_count) as stats:
        return await run_model_answer(req, checked, stats)


@router.post("/feedback", response_model=FeedbackResponse, tags=["learning"])
async def feedback(req: FeedbackRequest) -> FeedbackResponse:
    """실패 주입 질문에 대한 답을 평가한다."""
    checked = check_code(req.code)
    _check_constraint(req.constraint, checked)
    async with agent_call("feedback", checked.facts.line_count) as stats:
        return await run_feedback(req, checked, stats)


@router.post("/summary", response_model=SummaryResponse, tags=["learning"])
async def summary(req: SummaryRequest) -> SummaryResponse:
    """1~5단계 학습 기록으로 핵심 정리를 만든다. 코드는 받지 않는다(기록에 줄·심볼이 있음)."""
    async with agent_call("summary") as stats:
        return await run_summary(req, stats)


@router.get("/study-history", response_model=StudyHistoryResponse, tags=["local storage"])
def get_study_history() -> dict:
    """로컬 파일에 저장된 학습 이력과 실제 저장 경로를 돌려준다."""
    return read_history()


@router.put("/study-history", response_model=StudyHistoryResponse, tags=["local storage"])
def put_study_history(document: StudyHistoryDocument) -> dict:
    """기존 메타데이터 기록을 로컬 파일로 옮긴다."""
    return write_history(document)


# /study-history/{record_id}보다 먼저 등록해야 "location"이 기록 id로 잡히지 않는다(기록 id는 UUID).
@router.put(
    "/study-history/location",
    response_model=StudyHistoryLocationResponse,
    tags=["local storage"],
)
def put_study_history_location() -> dict:
    """서버 PC에 폴더 선택 창을 띄워 학습 기록 저장 폴더를 바꾼다.

    본문 없는 PUT이라 다른 사이트가 보낸 요청은 CORS 사전 확인에서 막힌다(CORS를 열지 않는다).
    """
    return change_history_location(choose_directory)


@router.put("/study-history/{record_id}", response_model=StudyHistoryResponse, tags=["local storage"])
def put_study_history_record(record_id: str, record: StudyHistoryRecord) -> dict:
    """학습 세션 전체 내용을 로컬 파일에 저장하거나 갱신한다."""
    if record_id != record.id:
        from server.errors import ApiError, ErrorCode

        raise ApiError(400, ErrorCode.INPUT_INVALID, "학습 기록 식별자가 일치하지 않아요.")
    return upsert_history_record(record)


@router.delete("/study-history", response_model=StudyHistoryResponse, tags=["local storage"])
def delete_study_history() -> dict:
    """로컬 학습 이력 파일을 삭제한다."""
    return remove_history()
