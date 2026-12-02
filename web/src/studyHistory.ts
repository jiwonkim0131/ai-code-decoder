import type { AnalyzeResponse, Constraint, FeedbackResponse, Level, OptionId, ScenarioResponse, SummaryResponse, Verdict } from "./api/client";

const LEGACY_STORAGE_KEY = "ai-code-tutor:study-history:v1";
const STORAGE_VERSION = 1;
const MAX_RECORDS = 100;

export type StudyHistoryAvailability = { available: boolean; path: string | null; records: StudyRecord[] };

export type StudyStatus = "in_progress" | "completed" | "interrupted";
export type StudySnapshot = {
  code: string;
  question: string;
  focusLines: number[];
  stage: number;
  reached: number;
  analysis: AnalyzeResponse;
  selectedStep: number | null;
  dpIndex: number;
  choice: OptionId | null;
  reason: string;
  verdicts: Record<string, Verdict>;
  constraintList: Constraint[] | null;
  constraintId: string | null;
  applied: Partial<Record<string, { scenario: ScenarioResponse; answer: string; feedback: FeedbackResponse | null; modelAnswer: string | null; showModel: boolean }>>;
  summary: SummaryResponse | null;
  summaryCreatedAt: string | null;
};

export type StudyRecord = {
  id: string;
  startedAt: string;
  updatedAt: string;
  completedAt: string | null;
  language: string;
  level: Level;
  stage: number;
  activeSeconds: number;
  activeSecondsByDay: Record<string, number>;
  status: StudyStatus;
  snapshot?: StudySnapshot | null;
};

function localDateKey(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function isRecord(value: unknown): value is StudyRecord {
  if (!value || typeof value !== "object") return false;
  const item = value as Partial<StudyRecord>;
  return typeof item.id === "string" && typeof item.startedAt === "string" &&
    typeof item.updatedAt === "string" && typeof item.language === "string" &&
    (item.level === "basic" || item.level === "work" || item.level === "deep") &&
    typeof item.stage === "number" && typeof item.activeSeconds === "number" &&
    !!item.activeSecondsByDay && typeof item.activeSecondsByDay === "object" &&
    (item.status === "in_progress" || item.status === "completed" || item.status === "interrupted");
}

export function normalizeStudyRecords(records: StudyRecord[]): StudyRecord[] {
  const monday = localDateKey(mondayOf(new Date()));
  const today = localDateKey(new Date());
  const sorted = records
    .map((record) => ({
      ...record,
      status: record.status,
      activeSecondsByDay: Object.fromEntries(Object.entries(record.activeSecondsByDay).filter(([day]) => day >= monday && day <= today)),
    }))
    .sort((a, b) => Date.parse(b.startedAt) - Date.parse(a.startedAt))
    .slice(0, MAX_RECORDS);
  let keptActive = false;
  return sorted.map((record) => {
    if (record.status !== "in_progress") return record;
    if (!keptActive && record.snapshot) {
      keptActive = true;
      return record;
    }
    return { ...record, status: "interrupted" };
  });
}

function parseResponse(data: unknown): StudyHistoryAvailability {
  if (!data || typeof data !== "object") throw new Error("학습 기록 서버 응답이 올바르지 않아요.");
  const value = data as { available?: unknown; path?: unknown; records?: unknown };
  if (typeof value.available !== "boolean" || !Array.isArray(value.records) || !value.records.every(isRecord)) {
    throw new Error("학습 기록 서버 응답이 올바르지 않아요.");
  }
  return { available: value.available, path: typeof value.path === "string" ? value.path : null, records: value.records };
}

async function requestHistory(method: "GET" | "PUT" | "DELETE", records?: StudyRecord[]): Promise<StudyHistoryAvailability> {
  let response: Response;
  try {
    response = await fetch("/api/study-history", {
      method,
      headers: method === "PUT" ? { "Content-Type": "application/json" } : undefined,
      body: method === "PUT" ? JSON.stringify({ version: STORAGE_VERSION, records: records?.slice(0, MAX_RECORDS) ?? [] }) : undefined,
    });
  } catch {
    throw new Error("로컬 파일 저장 서버에 연결하지 못했어요.");
  }
  const data = await response.json().catch(() => null);
  if (!response.ok) throw new Error(data?.error?.message ?? "학습 기록 파일에 접근하지 못했어요.");
  return parseResponse(data);
}

export const fetchStudyRecords = () => requestHistory("GET");
export const saveStudyRecords = (records: StudyRecord[]) => requestHistory("PUT", records);
export async function saveStudyRecord(record: StudyRecord): Promise<StudyHistoryAvailability> {
  let response: Response;
  try {
    response = await fetch(`/api/study-history/${encodeURIComponent(record.id)}`, {
      method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(record),
    });
  } catch {
    throw new Error("로컬 파일 저장 서버에 연결하지 못했어요.");
  }
  const data = await response.json().catch(() => null);
  if (!response.ok) throw new Error(data?.error?.message ?? "학습 기록 파일에 접근하지 못했어요.");
  return parseResponse(data);
}
export const deleteStudyRecords = () => requestHistory("DELETE");

/** moved: 기록을 새 폴더로 옮김, adopted: 새 폴더에 있던 기록 파일을 씀, unchanged: 같은 폴더, cancelled: 창을 닫음 */
export type StudyHistoryLocationOutcome = "moved" | "adopted" | "unchanged" | "cancelled";
const LOCATION_OUTCOMES: readonly string[] = ["moved", "adopted", "unchanged", "cancelled"];

/** 로컬 서버가 OS 폴더 선택 창을 띄우고, 고른 폴더로 기록 파일 위치를 바꾼다. 창을 닫을 때까지 기다린다. */
export async function changeStudyHistoryLocation(): Promise<StudyHistoryAvailability & { outcome: StudyHistoryLocationOutcome }> {
  let response: Response;
  try {
    response = await fetch("/api/study-history/location", { method: "PUT" });
  } catch {
    throw new Error("로컬 파일 저장 서버에 연결하지 못했어요.");
  }
  const data = await response.json().catch(() => null);
  if (!response.ok) throw new Error(data?.error?.message ?? "저장 위치를 바꾸지 못했어요.");
  const outcome: unknown = data?.outcome;
  if (typeof outcome !== "string" || !LOCATION_OUTCOMES.includes(outcome)) throw new Error("학습 기록 서버 응답이 올바르지 않아요.");
  return { ...parseResponse(data), outcome: outcome as StudyHistoryLocationOutcome };
}

/** 기존 버전에서 브라우저에 저장했던 기록을 로컬 파일로 한 번 옮길 때만 읽는다. */
export function readLegacyStudyRecords(): StudyRecord[] {
  try {
    const stored = localStorage.getItem(LEGACY_STORAGE_KEY);
    if (!stored) return [];
    const parsed = JSON.parse(stored) as { version?: number; records?: unknown[] };
    if (parsed.version !== STORAGE_VERSION || !Array.isArray(parsed.records)) return [];
    return normalizeStudyRecords(parsed.records.filter(isRecord));
  } catch {
    return [];
  }
}

export function clearLegacyStudyRecords(): void {
  try {
    localStorage.removeItem(LEGACY_STORAGE_KEY);
  } catch {
    // The filesystem history remains authoritative; inaccessible legacy data is left untouched.
  }
}

export function createStudyRecord(language: string, level: Level, now = new Date()): StudyRecord {
  return {
    id: typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${now.getTime()}-${Math.random().toString(36).slice(2)}`,
    startedAt: now.toISOString(),
    updatedAt: now.toISOString(),
    completedAt: null,
    language,
    level,
    stage: 2,
    activeSeconds: 0,
    activeSecondsByDay: {},
    status: "in_progress",
  };
}

export function addActiveSeconds(record: StudyRecord, seconds: number, now = new Date()): StudyRecord {
  if (seconds <= 0) return record;
  const day = localDateKey(now);
  const weekStart = localDateKey(mondayOf(now));
  const currentWeek = Object.fromEntries(Object.entries(record.activeSecondsByDay).filter(([key]) => key >= weekStart && key <= day));
  return {
    ...record,
    updatedAt: now.toISOString(),
    activeSeconds: record.activeSeconds + seconds,
    activeSecondsByDay: {
      ...currentWeek,
      [day]: (currentWeek[day] ?? 0) + seconds,
    },
  };
}

export function mondayOf(date: Date): Date {
  const monday = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
  return monday;
}

export function weeklyStats(records: StudyRecord[], now = new Date()) {
  const monday = mondayOf(now);
  const nextMonday = new Date(monday);
  nextMonday.setDate(monday.getDate() + 7);
  let activeSeconds = 0;
  for (let date = new Date(monday); date < nextMonday; date.setDate(date.getDate() + 1)) {
    const key = localDateKey(date);
    activeSeconds += records.reduce((sum, record) => sum + (record.activeSecondsByDay[key] ?? 0), 0);
  }
  const completed = records.filter((record) => record.completedAt && new Date(record.completedAt) >= monday && new Date(record.completedAt) < nextMonday).length;
  return { activeSeconds, completed, monday, nextMonday };
}

export function formatStudyTime(seconds: number): string {
  const minutes = Math.floor(seconds / 60);
  const hours = Math.floor(minutes / 60);
  const remainder = minutes % 60;
  return hours > 0 ? `${hours}시간 ${remainder}분` : `${remainder}분`;
}

export function exportStudyRecords(records: StudyRecord[]): string {
  return JSON.stringify({ version: STORAGE_VERSION, exportedAt: new Date().toISOString(), records }, null, 2);
}
