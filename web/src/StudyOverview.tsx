import { useState } from "react";
import { formatStudyTime, weeklyStats, type StudyRecord, type StudyStatus } from "./studyHistory";

const LEVEL_NAMES = { basic: "입문", work: "실무", deep: "심화" } as const;
const STATUS_LABELS: Record<StudyStatus, string> = {
  completed: "완료",
  in_progress: "진행 중",
  interrupted: "중단됨",
};

function formatDate(value: string): string {
  return new Intl.DateTimeFormat("ko-KR", { month: "long", day: "numeric", weekday: "short" }).format(new Date(value));
}

export function StudyOverview({
  records,
  storageAvailable,
  storagePath,
  storageLoading,
  storageError,
  onChangeLocation,
  onExport,
  onClear,
  onResume,
}: {
  records: StudyRecord[];
  storageAvailable: boolean;
  storagePath: string | null;
  storageLoading: boolean;
  storageError: string | null;
  onChangeLocation: () => Promise<string | null>;
  onExport: () => void;
  onClear: () => void | Promise<void>;
  onResume: (record: StudyRecord) => void;
}) {
  const [showAll, setShowAll] = useState(false);
  const [choosingFolder, setChoosingFolder] = useState(false);
  const [locationNotice, setLocationNotice] = useState<string | null>(null);
  const stats = weeklyStats(records);
  const weekEnd = new Date(stats.nextMonday);
  weekEnd.setDate(weekEnd.getDate() - 1);

  const clearHistory = () => {
    if (window.confirm("저장된 학습 기록 파일을 삭제할까요? 삭제한 기록은 복구할 수 없습니다.")) void onClear();
  };

  // 폴더 선택 창은 로컬 서버가 OS 창으로 띄운다. 사용자가 고르거나 닫을 때까지 응답이 오지 않는다.
  const changeLocation = async () => {
    setChoosingFolder(true);
    setLocationNotice(null);
    try {
      setLocationNotice(await onChangeLocation());
    } finally {
      setChoosingFolder(false);
    }
  };

  return (
    <section className="study-overview" aria-labelledby="study-overview-title">
      <div className="overview-heading">
        <div>
          <span className="overview-kicker">STUDY DESK　/　LOCAL HISTORY</span>
          <h2 id="study-overview-title">이번 주 학습</h2>
          <p>{formatDate(stats.monday.toISOString())} — {formatDate(weekEnd.toISOString())}</p>
          <p className="history-filepath">{storageLoading ? "로컬 기록 파일을 확인하고 있어요…" : storageAvailable ? <>파일 저장 위치: <code>{storagePath}</code></> : storageError ?? "로컬 파일 저장소에 연결되지 않았어요."}</p>
          {storageAvailable && storageError && <p className="history-storage-error" role="alert">{storageError}</p>}
          <p className="history-location-notice" role="status">
            {choosingFolder ? "폴더 선택 창이 열렸어요. 보이지 않으면 다른 창 뒤를 확인해 주세요." : locationNotice}
          </p>
        </div>
        <div className="history-actions">
          <button onClick={changeLocation} disabled={!storageAvailable || storageLoading || choosingFolder}>{choosingFolder ? "폴더 선택 중…" : "저장 경로 변경"}</button>
          <button onClick={onExport} disabled={!storageAvailable || records.length === 0}>기록 내보내기</button>
          <button className="history-clear" onClick={clearHistory} disabled={!storageAvailable || records.length === 0}>기록 파일 삭제</button>
        </div>
      </div>

      <div className="overview-stats">
        <article className="overview-stat">
          <span>이번 주 완료</span><strong>{stats.completed}<small> 회</small></strong>
          <i aria-hidden="true">✓</i>
        </article>
        <article className="overview-stat">
          <span>이번 주 활성 학습 시간</span><strong>{formatStudyTime(stats.activeSeconds)}</strong>
          <i aria-hidden="true">◷</i>
        </article>
        <article className="overview-stat overview-stat-note">
          <span>시간 계산 기준</span><strong>화면을 보고 있는 동안</strong>
          <small>다른 탭으로 이동하면 자동으로 멈춰요.</small>
        </article>
      </div>

      <div className="history-heading"><h3>{showAll ? "전체 학습 기록" : "최근 학습"}</h3><div><span>{records.length}건</span><button className="history-toggle" onClick={() => setShowAll((show) => !show)}>{showAll ? "최근 기록만" : "전체 기록 보기"}</button></div></div>
      {records.length ? (
        <ol className="history-list">
          {(showAll ? records : records.slice(0, 5)).map((record) => (
            <li key={record.id} className="history-row">
              <span className={`history-status ${record.status}`} aria-label={STATUS_LABELS[record.status]}>
                {record.status === "completed" ? "✓" : record.status === "in_progress" ? "◷" : "↗"}
              </span>
              <div className="history-description">
                <strong>{record.language} 코드 학습</strong>
                <span>{formatDate(record.startedAt)} · {LEVEL_NAMES[record.level]} · {record.stage}/6단계까지</span>
              </div>
              <div className="history-duration"><strong>{formatStudyTime(record.activeSeconds)}</strong><span>{STATUS_LABELS[record.status]}</span></div>
              {record.snapshot && <button className="history-resume-button" onClick={() => onResume(record)}>{record.status === "completed" ? "다시 보기" : "이어서 하기"}</button>}
            </li>
          ))}
        </ol>
      ) : storageAvailable ? (
        <div className="history-empty"><span aria-hidden="true">⌘</span><strong>아직 저장된 학습 기록이 없어요.</strong><p>코드 분석을 시작하면 이곳에 학습 시간과 진행 상태가 기록됩니다.</p></div>
      ) : (
        <div className="history-empty"><span aria-hidden="true">⌘</span><strong>로컬 파일에 연결할 수 없어요.</strong><p>로컬 서버를 실행하면 학습 기록을 파일에 저장할 수 있습니다.</p></div>
      )}
      <p className="history-privacy">코드, 질문·답변, AI 분석과 학습 설명을 위 경로의 파일에 저장합니다. 이 컴퓨터에서 다시 열어 이어서 학습할 수 있습니다.</p>
    </section>
  );
}
