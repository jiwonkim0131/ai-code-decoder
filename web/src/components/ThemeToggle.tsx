// 상단바 테마 버튼(아이콘만). 누를 때마다 시스템 → 라이트 → 다크 순서로 바뀐다.
// 상단바 한 줄에 단계 경로가 꽉 차 있어 글자 없이 아이콘만 두고, 이름은 title·aria-label로 알린다.
import { useTheme, type ThemePreference } from "../theme";

const NEXT: Record<ThemePreference, ThemePreference> = { system: "light", light: "dark", dark: "system" };
const LABEL: Record<ThemePreference, { icon: string; text: string; description: string }> = {
  system: { icon: "◐", text: "시스템", description: "시스템 설정 따름" },
  light: { icon: "☀", text: "라이트", description: "라이트 모드" },
  dark: { icon: "☾", text: "다크", description: "다크 모드" },
};

export function ThemeToggle() {
  const [preference, setPreference] = useTheme();
  const current = LABEL[preference];
  const next = LABEL[NEXT[preference]];

  return (
    <button
      className="theme-toggle"
      aria-label={`화면 테마: ${current.description} (누르면 ${next.text})`}
      title={`화면 테마: ${current.description} · 누르면 ${next.text}`}
      onClick={() => setPreference(NEXT[preference])}
    >
      <span aria-hidden="true">{current.icon}</span>
    </button>
  );
}
