import { fresh, labels, state } from "../state.js";
import { allSeen, portrait, seenTeamHP } from "../components/character.js";
import { C, alive, cp, resolve } from "../core/battle.js";
import { $, app, bind, bindAll, esc, fmt } from "../components/dom.js";
import { beginTurn, stopTimer } from "../core/session.js";
import { renderTemplate, setScreen } from "../router.js";
import { actionName } from "../core/rules.js";
import { showLog } from "../components/modal.js";
import { setup } from "./setup.js";
import { chooseAI } from "../ai/index.js";

export function resultSlot(c, s) {
  return (
    '<div class="row roster-line">' +
    (s === 1 && !c.seen && state.game.winner === null
      ? '<span class="character">' +
        portrait(null, "tiny") +
        "<span>미출전</span></span><small>비공개</small>"
      : '<span class="character">' +
        portrait(C(c.id), "tiny " + (c.hp <= 0 ? "dead" : "")) +
        "<span>" +
        esc(C(c.id).name) +
        '</span></span><b class="' +
        (c.hp ? "green" : "red") +
        '">' +
        fmt(c.hp) +
        "</b>") +
    "</div>"
  );
}

export function result() {
  stopTimer();
  setScreen("result");
  let ours = state.logs.filter((e) => e.s === 0),
    att = ours.filter((e) => e.type === "attack"),
    stats = [
      [
        "시간 초과",
        ours.filter((e) => e.type === "timeout").length + "회",
      ],
      ["회피당한 공격", att.filter((e) => e.dodged).length + "회"],
      ["실제 공격 피해", fmt(att.reduce((n, e) => n + e.hit, 0))],
      ["반동 손실", fmt(att.reduce((n, e) => n + e.recoil, 0))],
      [
        "초과 데미지",
        fmt(
          att
            .filter((e) => !e.dodged)
            .reduce((n, e) => n + e.damage - e.hit, 0),
        ),
      ],
      ["아이템 소모", state.game.p[0].used + " / 4"],
    ];
  app.innerHTML =
    renderTemplate("result", {
    outcomeColor: state.game.winner === 0 ? "green" : "red",
    outcome: state.game.winner === 0 ? "승리!" : "패배",
    turn: state.game.turn,
    model: labels[state.game.config.model],
    style: labels[state.game.aiStyle],
    teams: state.game.p
      .map(
        (p, s) =>
          '<div class="panel stack"><h2>' +
          (s === 0 ? "우리 팀" : "AI 팀") +
          "</h2>" +
          p.team.map((c) => resultSlot(c, s)).join("") +
          "</div>",
      )
      .join(""),
    stats: stats
      .map(
        ([n, v]) =>
          '<div class="statcell"><small>' +
          n +
          "</small><b>" +
          v +
          "</b></div>",
      )
      .join(""),
    reviewRows: state.history
      .filter((h) => h.action)
      .map(
        (h, i) =>
          '<div class="review-row"><div><b>TURN ' +
          h.state.turn +
          "</b> · " +
          esc(actionName(h.state.p[0], h.action)) +
          "<br><small>상대: " +
          esc(actionName(h.state.p[1], h.ai)) +
          '</small></div><div class="chips"><button class="small" data-review="' +
          i +
          '">대안 분석</button>' +
          (state.game.config.mode === "practice"
            ? '<button class="small" data-replay="' +
              i +
              '">다시 연습</button>'
            : "") +
          '</div><div id="review-' +
          i +
          '" class="hidden" style="width:100%"></div></div>',
      )
      .join("")
  });
  bind("#showLog", showLog);
  bind("#again", () => {
    state.cfg = state.settings[state.game.config.mode];
    if (state.cfg.mode === "real") {
      let keep = state.cfg;
      state.cfg = state.settings.real = fresh("real");
      state.cfg.caps = keep.caps.slice();
      state.cfg.capPresets = keep.capPresets.slice();
      state.cfg.level = keep.level;
    }
    setup();
  });
  bindAll("[data-review]", (b) => review(+b.dataset.review));
  bindAll("[data-replay]", (b) => {
    if (state.game.config.mode !== "practice") return;
    let i = +b.dataset.replay,
      h = state.history[i];
    state.game = cp(h.state);
    state.logs = state.logs.slice(0, h.logLength);
    state.history = state.history.slice(0, i);
    beginTurn();
  });
}

export function review(i) {
  let h = state.history[i],
    box = $("#review-" + i);
  if (!box.classList.contains("hidden")) {
    box.classList.add("hidden");
    return;
  }
  let alternative = chooseAI(h.state, 0, "hard", { style: "balanced" });
  let actual = resolve(h.state, [h.action, h.ai]),
    counter = resolve(h.state, [alternative, h.ai]);
  let row = (n, a, b) =>
    `<tr><td>${n}</td><td>${a}</td><td>${b}</td></tr>`;
  let total = (g, s) =>
    s === 1
      ? seenTeamHP(g.p[s])
      : g.p[s].team.reduce((n, c) => n + c.hp, 0);
  let damage = (g, s) =>
    g.events
      .filter((e) => e.s === s && e.type === "attack")
      .reduce((n, e) => n + e.hit, 0);
  box.classList.remove("hidden");
  box.innerHTML = `<div class="panel stack"><b>대안: ${esc(actionName(h.state.p[0], alternative))}</b><small>당시 공개 정보로 AI가 선택한 행동입니다. 아래는 실제 상대 행동이 그대로였을 경우의 한 턴 비교이며, 승리를 보장하지 않습니다.</small><div class="tablewrap"><table><thead><tr><th>항목</th><th>실제</th><th>AI 대안</th></tr></thead><tbody>${row("우리 팀 잔여 HP", fmt(total(actual, 0)), fmt(total(counter, 0)))}${row(allSeen(actual.p[1]) && allSeen(counter.p[1]) ? "상대 팀 잔여 HP" : "출전 확인 상대 잔여 HP", fmt(total(actual, 1)), fmt(total(counter, 1)))}${row("우리 공격 피해", fmt(damage(actual, 0)), fmt(damage(counter, 0)))}${row("우리 사용권 소모", actual.p[0].used - h.state.p[0].used, counter.p[0].used - h.state.p[0].used)}${row("우리 생존 수", alive(actual.p[0]), alive(counter.p[0]))}</tbody></table></div></div>`;
}
