import { renderTemplate } from "../router.js";
import { state } from "../state.js";
import { capField, capValid, selectOpts, teamError, teamPanel } from "./setup.js";

export function practiceMarkup() {
  const { cfg, pausedPractice } = state;
  return renderTemplate("practice", {
    resume: pausedPractice ? '<button id="resume" class="small">진행 중 연습 계속</button>' : "",
    ourCap: capField(0, "우리 팀 HP 제한", false),
    enemyCap: capField(1, "상대 팀 HP 제한", false),
    levels: selectOpts([["easy", "하"], ["normal", "중"], ["hard", "상"]], cfg.level),
    models: selectOpts([["v2", "Ver2"], ["v31", "Ver3.1"], ["v4", "Ver4.0"]], cfg.model),
    times: selectOpts([["60", "60초"], ["90", "90초"], ["120", "120초"], ["custom", "직접 입력"]], cfg.timePreset),
    customTime: cfg.timePreset === "custom" ? '<input type="number" id="seconds" min="1" max="3600" step="1" value="' + cfg.seconds + '" aria-label="턴 시간(초)">' : "",
    styles: selectOpts([["random","랜덤"],["balanced","균형"],["pressure","압박"],["preserve","보존"]], cfg.style),
    ourTeam: teamPanel(0),
    enemyTeam: cfg.manual ? teamPanel(1) : '<div class="panel stack"><div class="row"><h2>상대 팀</h2><span class="tag">자동</span></div><p class="muted">HP 제한에 맞춰 AI가 자동으로 편성합니다. 미출전 선수는 공개되지 않습니다.</p></div>',
    manualLabel: cfg.manual ? "상대 자동 편성으로 변경" : "상대 직접 편성",
    startDisabled: teamError(0) || !capValid(cfg.caps[1]) || (cfg.manual && teamError(1)) || !Number.isInteger(cfg.seconds) || cfg.seconds < 1 || cfg.seconds > 3600 ? "disabled" : ""
  });
}
