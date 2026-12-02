import type { ReactNode } from "react";

type Concept = {
  id: string;
  name: string;
  english: string;
  mood: string;
  palette: string;
  className: string;
  preview: ReactNode;
};

const tasks = ["리스트 컴프리헨션 이해하기", "비동기 처리 비교하기", "오늘 배운 내용 정리"];

function MiniDashboard({ variant }: { variant: string }) {
  return (
    <div className={`mini-dash ${variant}`}>
      <aside className="mini-side"><b>⌘ {variant === "pixel" ? "STUDY.EXE" : "CODE / LAB"}</b><span>◉ 오늘의 학습</span><span>▤ 학습 노트</span><span>◷ 기록</span><small>WEEK 48 · 2026</small></aside>
      <div className="mini-content">
        <div className="mini-top"><span>MONDAY, NOVEMBER 29</span><span>⌕　●</span></div>
        <div className="mini-welcome"><div><small>GOOD MORNING, SOPHIA</small><h3>{variant === "editorial" ? "오늘, 코드를 읽는 시간." : variant === "retro" ? "오늘의 공부를 시작해요!" : "오늘의 학습 대시보드"}</h3><p>작은 이해가 쌓여 나만의 실력이 됩니다.</p></div><div className="mini-streak">🔥 <b>7일</b><small>연속 학습</small></div></div>
        <div className="mini-stats"><div><small>이번 주 학습</small><b>04<span> / 06</span></b></div><div><small>완료한 단계</small><b>12</b></div><div><small>집중 시간</small><b>2h 40m</b></div><div><small>학습 진행률</small><b>68%</b></div></div>
        <div className="mini-columns"><div className="mini-panel mini-progress"><div className="mini-panel-head"><b>이번 주 여정</b><small>학습 진행률</small></div><div className="mini-bars"><i/><i/><i/><i/><i/><i/><i/></div><div className="mini-days"><span>월</span><span>화</span><span>수</span><span>목</span><span>금</span><span>토</span><span>일</span></div></div><div className="mini-panel mini-tasks"><div className="mini-panel-head"><b>오늘 할 일</b><small>1 / 3 완료</small></div>{tasks.map((task, i) => <div className="mini-task" key={task}><span>{i === 0 ? "✓" : "○"}</span>{task}</div>)}</div></div>
        <div className="mini-bottom"><div><small>NOW FOCUSING</small><b>Python · 반복문과 자료 구조</b></div><div className="mini-timer">25:00 <button>집중 시작　▶</button></div></div>
      </div>
    </div>
  );
}

const concepts: Concept[] = [
  { id: "01", name: "뉴욕 잡지", english: "THE STUDY EDITION", mood: "에디토리얼 · 세리프 타이포 · 넉넉한 여백", palette: "잉크 블랙 / 페이퍼 크림 / 버건디", className: "editorial", preview: <MiniDashboard variant="editorial" /> },
  { id: "02", name: "핀터레스트 스터디 플래너", english: "A DESK OF YOUR OWN", mood: "무드보드 · 사진 타일 · 파스텔 메모", palette: "세이지 / 버터 옐로 / 로즈", className: "planner", preview: <MiniDashboard variant="planner" /> },
  { id: "03", name: "도트 게임", english: "QUEST LOG: LEARN", mood: "픽셀 테두리 · 퀘스트 · 경험치 보상", palette: "딥 네이비 / 픽셀 민트 / 코인 골드", className: "pixel", preview: <MiniDashboard variant="pixel" /> },
  { id: "04", name: "레트로 × 라벤더", english: "STUDY DESK · 1998", mood: "초기 웹 창 · 크롬 버튼 · 스튜디오 라벤더", palette: "라벤더 / 연보라 / 웜 화이트", className: "retro chosen", preview: <MiniDashboard variant="retro" /> },
  { id: "05", name: "과학 테크", english: "COGNITIVE SYSTEMS / 01", mood: "다크 모드 · 그리드 · 계기판", palette: "차콜 / 일렉트릭 블루 / 앰버", className: "science", preview: <MiniDashboard variant="science" /> },
  { id: "06", name: "디지털 러닝 스튜디오", english: "YOUR LEARNING SPACE", mood: "정돈된 SaaS · 부드러운 카드 · 선명한 지표", palette: "웜 화이트 / 라벤더 / 코랄", className: "studio", preview: <MiniDashboard variant="studio" /> },
];

export function ConceptGallery({ onBack }: { onBack: () => void }) {
  return <div className="concept-gallery"><header className="concept-header"><button className="concept-back" onClick={onBack}>← 프로젝트로 돌아가기</button><span>AI CODE TUTOR　/　DESIGN STUDY</span><span>01 — 06</span></header>
    <main className="concept-main"><div className="concept-intro"><div><p className="concept-kicker">VISUAL DIRECTIONS · ROUND 01</p><h1>어떤 분위기에서<br/><em>배우고 싶나요?</em></h1></div><p>같은 학습 경험을 여섯 가지 시각 언어로 펼쳐봤어요.<br/>마음에 드는 방향을 골라 다음 단계에서 더 구체화해요.</p></div>
      <div className="concept-grid">{concepts.map((concept) => <article className={`concept-card ${concept.className}`} key={concept.id}><div className="concept-meta"><span>{concept.id} / CONCEPT</span>{concept.className.includes("chosen") ? <b className="chosen-tag">선택한 방향</b> : <span className="concept-arrow">↗</span>}</div>{concept.preview}<div className="concept-caption"><div><h2>{concept.name}</h2><span className="concept-english">{concept.english}</span></div><p>{concept.mood}</p><div className="concept-palette"><span>{concept.palette}</span><span className="swatches"><i/><i/><i/></span></div></div></article>)}</div>
      <section className="chosen-detail" aria-labelledby="chosen-title">
        <div className="chosen-heading"><div><p className="concept-kicker">02 SELECTED　/　03 CONCEPT DETAILS</p><h2 id="chosen-title">레트로 스터디 데스크</h2><p>익숙한 데스크톱 인터페이스의 재미에, 오래 머물러도 편안한 연보라 톤을 입힙니다.</p></div><span className="chosen-stamp">DESIGN<br/>DIRECTION<br/>04 × 06</span></div>
        <div className="chosen-layout"><div className="chosen-screen"><div className="chosen-screen-label"><span>MAIN SCREEN — TODAY</span><span>학습 홈 화면 시안</span></div><MiniDashboard variant="chosen" /></div>
          <div className="chosen-specs">
            <section><h3>COLOR SYSTEM</h3><p>라벤더가 주요 동작과 현재 위치를 안내하고, 넓은 배경은 따뜻한 흰색으로 두어 읽기 편하게 유지합니다.</p><div className="palette-list"><div><i className="sw-lavender"/><span><b>라벤더</b><small>#7463D9 · 주요 버튼 / 진행 상태</small></span></div><div><i className="sw-lilac"/><span><b>연보라</b><small>#EEEAF8 · 카드 / 선택 영역</small></span></div><div><i className="sw-paper"/><span><b>웜 화이트</b><small>#F8F7FB · 기본 배경</small></span></div><div><i className="sw-ink"/><span><b>잉크 네이비</b><small>#292A3B · 본문 / 창 테두리</small></span></div></div></section>
            <section><h3>SHAPE & TYPE</h3><p>창 제목 표시줄과 작은 픽셀 포인트로 레트로 분위기를 냅니다. 학습 카드와 본문은 단정한 산세리프 글꼴을 사용하고, 숫자와 시간은 고정폭 글꼴로 구분합니다.</p><div className="spec-chips"><span>창 프레임 + 얇은 테두리</span><span>작은 픽셀 장식</span><span>큰 제목은 또렷하게</span><span>시간은 모노스페이스</span></div></section>
            <section><h3>INTERACTION</h3><p>완료 항목은 체크 표시, 진행 중인 학습은 라벤더 강조, 집중 타이머는 별도 창처럼 보여 상태를 빠르게 알아봅니다.</p></section>
          </div></div>
        <div className="chosen-principles"><b>화면에 담는 학습 정보</b><span>연속 학습일</span><span>이번 주 진행률</span><span>오늘 할 일</span><span>집중 타이머</span><span>최근 학습 주제</span></div>
      </section>
      <footer className="concept-footer"><span>REFERENCE NOTES · 첨부한 학습 대시보드, 스터디 플래너, 편집 디자인, 도트 UI, 레트로 데스크톱 이미지를 참고해 구성</span><span>STEP 01　/　후보지 선정</span></footer>
    </main></div>;
}
