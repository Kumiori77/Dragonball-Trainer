import { beginTurn, stopTimer } from "../core/session.js";
import { renderTemplate, setScreen } from "../router.js";
import { state } from "../state.js";
import { app, bind, bindAll, fmt } from "../components/dom.js";
import { charInfo, fighter, viewCharacter, hpLabel, unrevealedHidden } from "../components/character.js";
import { C } from "../core/battle.js";
import { showLog } from "../components/modal.js";
import { playDeployment } from "./animation.js";

export function replaceUI() {
  stopTimer();
  setScreen("replace");
  let p = state.game.p[0];
  app.innerHTML = renderTemplate("deployment", {
    turn: state.game.turn,
    initiativeColor: state.game.first === 0 ? "green" : "orange",
    initiative: state.game.first === 0 ? "선공" : "후공",
    choices: p.team
      .map(
        (c, i) =>
          '<button data-deploy="' +
          i +
          '" class="row ' +
          (state.deployPick === i ? "selected" : "") +
          '" ' +
          (c.hp <= 0 ? "disabled" : "") +
          ">" +
          charInfo(viewCharacter(C(c.id), c.seen), c.hp <= 0 ? "dead" : "") +
          "<b>" +
          hpLabel(unrevealedHidden(c) ? null : c.hp) +
          "</b></button>",
      )
      .join(""),
    confirmDisabled: state.deployPick == null ? "disabled" : "",
    enemy: fighter(state.game.p[1], true),
  });
  bind("#showLog", showLog);
  bindAll("[data-deploy]", (b) => {
    let i = +b.dataset.deploy;
    state.deployPick = state.deployPick === i ? null : i;
    replaceUI();
  });
  bind("#deployConfirm", () => {
    if (state.deployPick == null || state.screen !== "replace") return;
    playDeployment(0, state.deployPick, beginTurn);
  });
}
