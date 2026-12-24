import { renderTemplate } from "../router.js";
import { capField, capValid, realQuotaLabel, selectOpts, teamError, teamPanel } from "./setup.js";
import { state } from "../state.js";
import { AI_BOSS_CHANCE, BOSS_DRAW_CHANCE, BOSS_DRAW_MAX, REAL_POOL_SIZE } from "../core/roster.js";

export function rankedMarkup(locked) {
  const { cfg } = state;
  return renderTemplate("ranked", {
    ourCap: capField(0, "공통 팀 HP 제한", locked),
    locked: locked ? "disabled" : "",
    levels: selectOpts([["easy","하"],["normal","중"],["hard","상"]], cfg.level),
    poolSize: REAL_POOL_SIZE,
    quotaLabel: realQuotaLabel,
    playerBoss: Math.round(BOSS_DRAW_CHANCE * 100),
    aiBoss: Math.round(AI_BOSS_CHANCE[cfg.level] * 100),
    bossMax: BOSS_DRAW_MAX,
    drawButton: !locked ? '<button id="draw" class="primary" ' + (!capValid(cfg.caps[0]) ? "disabled" : "") + '>캐릭터 후보 추첨</button>' : "",
    teamSection: !locked ? "" : '<div class="grid setup section">' + teamPanel(0) +
      '<div class="panel stack"><h2>상대 팀</h2><p class="muted">AI 후보 ' + cfg.pools[1].length + '명에서 HP 제한에 맞춰 자동 편성합니다. 실제 캐릭터는 출전할 때 공개됩니다.</p></div></div>' +
      '<div class="panel section stack"><button class="primary" id="start" ' +
      (teamError(0) || !capValid(cfg.caps[1]) || (cfg.manual && teamError(1)) || !Number.isInteger(cfg.seconds) || cfg.seconds < 1 || cfg.seconds > 3600 ? "disabled" : "") +
      '>대전 시작</button><small>추첨 결과는 이번 대전에 고정됩니다.</small></div>'
  });
}
