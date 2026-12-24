import { fresh, state } from "./state.js";
import { $, bind } from "./components/dom.js";
import { stopTimer } from "./core/session.js";
import { home } from "./screens/home.js";

export function setScreen(name) {
  state.screen = name;
  $("#headerActions").innerHTML =
    name === "home" || name === "effects"
      ? ""
      : '<button class="small ghost" id="homeBtn">홈</button>';
  bind("#homeBtn", navigateHome);
}

export function navigateHome() {
  if (state.screen === "effects") return;
  if (state.screen === "battle" || state.screen === "replace") {
    let practice = state.game.config.mode === "practice";
    if (
      !confirm(
        practice
          ? "연습 대전을 일시정지하고 홈으로 가시겠습니까?"
          : "실전 대전을 종료하고 홈으로 가시겠습니까?",
      )
    )
      return;
    stopTimer();
    if (practice)
      state.pausedPractice = {
        game: state.game,
        history: state.history,
        logs: state.logs,
        items: state.items.slice(),
        skill: state.skill,
        swap: state.swap,
        deployPick: state.deployPick,
        aiAction: state.aiAction,
        pausedMs: state.pausedMs,
        screen: state.screen,
      };
  }
  if (
    state.cfg.mode === "real" &&
    state.screen === "setup" &&
    state.cfg.pools &&
    !confirm("현재 추첨 결과를 포기하고 홈으로 가시겠습니까?")
  )
    return;
  if (state.cfg.mode === "real") state.settings.real = fresh("real");
  home();
}

// Templates load once at startup. Rendering is synchronous during a match.
const templates = new Map();
const names = [
  "home",
  "practice",
  "ranked",
  "battle",
  "animation",
  "deployment",
  "result",
];
export async function loadTemplates() {
  await Promise.all(
    names.map(async (name) => {
      const response = await fetch(
        new URL("../templates/" + name + ".html", import.meta.url),
      );
      if (!response.ok)
        throw new Error(
          "템플릿 로드 실패: " + name + " (" + response.status + ")",
        );
      templates.set(name, await response.text());
    }),
  );
}
export function renderTemplate(name, values = {}) {
  if (!templates.has(name)) throw new Error("템플릿 미로드: " + name);

  return templates.get(name).replace(/\{\{\s*(\w+)\s*\}\}/g, (_, key) => {
    if (!Object.hasOwn(values, key))
      throw new Error("템플릿 값 누락: " + name + "." + key);

    return String(values[key] ?? "");
  });
}
