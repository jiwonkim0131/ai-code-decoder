// 라이트/다크 테마. 고른 값은 localStorage에 두고, 고르지 않았으면 OS 설정(prefers-color-scheme)을 따른다.
// 첫 화면이 번쩍이지 않도록 index.html 인라인 스크립트가 같은 규칙으로 data-theme을 먼저 정한다.
// 키·색값을 바꾸면 index.html 스크립트도 함께 바꿔야 한다.
import { useEffect, useState, useSyncExternalStore } from "react";

export type ThemePreference = "system" | "light" | "dark";
type Theme = "light" | "dark";

const STORAGE_KEY = "ai-code-tutor:theme";
// 브라우저 주소창 색. styles.css의 --bg와 같은 값
const THEME_COLOR: Record<Theme, string> = { light: "#f8f7fb", dark: "#17161f" };

const darkQuery = () => window.matchMedia("(prefers-color-scheme: dark)");

function readPreference(): ThemePreference {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (stored === "light" || stored === "dark") return stored;
  } catch {
    // 저장소를 못 쓰는 환경(사생활 보호 모드 등)은 OS 설정을 따른다
  }
  return "system";
}

function savePreference(preference: ThemePreference) {
  try {
    if (preference === "system") localStorage.removeItem(STORAGE_KEY);
    else localStorage.setItem(STORAGE_KEY, preference);
  } catch {
    // 저장에 실패해도 이번 방문 동안은 고른 테마가 유지된다
  }
}

function applyTheme(preference: ThemePreference) {
  const theme: Theme = preference === "system" ? (darkQuery().matches ? "dark" : "light") : preference;
  document.documentElement.dataset.theme = theme;
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", THEME_COLOR[theme]);
}

const appliedTheme = (): Theme => (document.documentElement.dataset.theme === "dark" ? "dark" : "light");

function subscribeAppliedTheme(onChange: () => void) {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  return () => observer.disconnect();
}

/** 지금 화면에 적용된 테마. 테마 버튼이나 OS 설정으로 바뀌면 다시 그린다. */
export const useAppliedTheme = () => useSyncExternalStore(subscribeAppliedTheme, appliedTheme);

export function useTheme() {
  const [preference, setPreference] = useState<ThemePreference>(readPreference);

  useEffect(() => {
    applyTheme(preference);
    savePreference(preference);
    if (preference !== "system") return;
    // 시스템 설정을 따르는 동안에는 OS 테마가 바뀌면 바로 반영한다
    const query = darkQuery();
    const onChange = () => applyTheme("system");
    query.addEventListener("change", onChange);
    return () => query.removeEventListener("change", onChange);
  }, [preference]);

  return [preference, setPreference] as const;
}
