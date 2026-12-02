// /api/* 호출. 타입은 contract/openapi.json에서 생성한 schema.ts만 쓴다(손으로 쓰지 않음).
import type { components } from "./schema";

type S = components["schemas"];
export type AnalyzeRequest = S["AnalyzeRequest"];
export type AnalyzeResponse = S["AnalyzeResponse"];
export type Step = S["Step"];
export type Evidence = S["Evidence"];
export type DecisionPoint = S["DecisionPoint"];
export type SecretFinding = S["SecretFinding"];
export type Verdict = S["Verdict"];
export type JudgeRequest = S["JudgeRequest"];
export type ScenarioResponse = S["ScenarioResponse"];
export type FeedbackResponse = S["FeedbackResponse"];
export type SummaryRequest = S["SummaryRequest"];
export type SummaryResponse = S["SummaryResponse"];
export type Constraint = S["Constraint"];
export type Level = NonNullable<AnalyzeRequest["level"]>;
export type OptionId = DecisionPoint["codeOption"];

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly details?: Record<string, unknown>,
  ) {
    super(message);
  }
}

async function post<T>(path: string, body: unknown): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, "network", "서버에 연결하지 못했어요.");
  }
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    const error = data?.error;
    if (error) throw new ApiError(response.status, error.code, error.message, error.details);
    if (response.status === 504) {
      throw new ApiError(504, "timeout", "시간이 오래 걸려요. 코드를 줄여 다시 시도해 주세요.");
    }
    throw new ApiError(response.status, "unknown", "알 수 없는 오류가 났어요.");
  }
  return data as T;
}

// 응답 캐시는 현재 실행 중에만 유지한다. 세션 기록은 서버의 로컬 파일에 별도로 저장한다.
const CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const responseCache = new Map<string, { expires: number; data: unknown }>();

try {
  for (let i = localStorage.length - 1; i >= 0; i--) {
    const key = localStorage.key(i);
    if (key?.startsWith("api-cache:")) localStorage.removeItem(key);
  }
} catch {
  // 브라우저 저장소를 사용할 수 없는 환경에서는 건너뛴다.
}

async function cacheKey(path: string, body: unknown): Promise<string> {
  const bytes = new TextEncoder().encode(path + JSON.stringify(body));
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  const hex = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
  return hex;
}

async function cachedPost<T>(path: string, body: unknown): Promise<T> {
  let key: string;
  try {
    key = await cacheKey(path, body);
  } catch {
    return post<T>(path, body);
  }
  const hit = responseCache.get(key);
  if (hit && hit.expires > Date.now()) return hit.data as T;
  const data = await post<T>(path, body);
  const now = Date.now();
  for (const [cacheKey, item] of responseCache) if (item.expires <= now) responseCache.delete(cacheKey);
  responseCache.set(key, { expires: now + CACHE_TTL_MS, data });
  return data;
}

export const api = {
  scan: (code: string) => post<S["ScanResponse"]>("/api/scan", { code }),
  analyze: (body: AnalyzeRequest) => post<AnalyzeResponse>("/api/analyze", body),
  judge: (body: JudgeRequest) => post<Verdict>("/api/judge", body),
  constraints: (code: string, steps: Step[]) =>
    cachedPost<S["ConstraintsResponse"]>("/api/constraints", { code, steps }),
  scenario: (code: string, constraint: Constraint, steps: Step[]) =>
    cachedPost<ScenarioResponse>("/api/scenario", { code, constraint, steps }),
  feedback: (code: string, constraint: Constraint, question: string, answer: string) =>
    post<FeedbackResponse>("/api/feedback", { code, constraint, question, answer }),
  modelAnswer: (code: string, constraint: Constraint, question: string) =>
    cachedPost<S["ModelAnswerResponse"]>("/api/model-answer", { code, constraint, question }),
  // 같은 학습 기록이면 같은 정리를 쓴다(기록이 바뀌면 키가 달라져 새로 만든다).
  summary: (body: SummaryRequest) => cachedPost<SummaryResponse>("/api/summary", body),
};

export const MAX_CODE_CHARACTERS = 20_000;
export const REDACTED = "<REDACTED>";

/** "값 가리기": findings의 (line, start, end) 범위를 REDACTED로 치환한다(서버 secrets.redact와 같은 규칙). */
export function redact(code: string, findings: SecretFinding[]): string {
  const lines = code.split("\n");
  const sorted = [...findings].sort((a, b) => a.line - b.line || b.start - a.start);
  for (const f of sorted) {
    const line = lines[f.line - 1];
    lines[f.line - 1] = line.slice(0, f.start) + REDACTED + line.slice(f.end);
  }
  return lines.join("\n");
}
