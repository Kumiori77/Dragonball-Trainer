import { stopTimer } from "../core/session.js";
import { closeModal } from "../components/modal.js";
import { renderTemplate, setScreen } from "../router.js";
import { app, bindAll } from "../components/dom.js";
import { portrait } from "../components/character.js";
import { C } from "../core/battle.js";
import { state } from "../state.js";
import { setup } from "./setup.js";
import { CHARACTERS } from "../data/characters.js";

export function home() {
  stopTimer();
  closeModal();
  setScreen("home");
  app.innerHTML = renderTemplate("home", {
    menuCards: [
      [
        "practice",
        "연습 대전",
        "HP와 AI 설정을 직접 조정하여 팀을 자유롭게 편성",
        14,
        18,
      ],
      [
        "real",
        "실전 대전",
        "무작위 후보로 제한된 시간 안에 승리를 노리는 대전",
        53,
        54,
      ],
      [
        "dex",
        "도감",
        `캐릭터 ${CHARACTERS.length}명의 HP, 기술, 각성 정보 확인`,
        55,
        59,
      ],
    ]
      .map(
        ([m, n, d, a, b]) =>
          '<button class="menu" data-menu="' +
          m +
          '"><div class="menuVisual ' +
          m +
          '">' +
          portrait(C(a)).replace("portrait ", "") +
          portrait(C(b)).replace("portrait ", "") +
          '</div><div class="menuBody"><strong>' +
          n +
          "</strong><small>" +
          d +
          "</small></div></button>",
      )
      .join(""),
  });
  bindAll("[data-menu]", (b) => {
    let m = b.dataset.menu;

    if (m === "dex") {
      window.location.href = "./encyclopedia.html";
    } else {
      state.cfg = state.settings[m];
      setup();
    }
  });
}
