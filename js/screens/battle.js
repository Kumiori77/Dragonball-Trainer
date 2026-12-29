import { labels, state } from "../state.js";
import { renderTemplate, setScreen } from "../router.js";
import { nextSelection, preview, validate } from "../core/rules.js";
import { C, active, keys, recoil } from "../core/battle.js";
import { app, bind, bindAll, esc, fmt, patchHTML } from "../components/dom.js";
import { clockText, submit } from "../core/session.js";
import { fighter, viewCharacter } from "../components/character.js";
import { itemImg } from "../components/item.js";
import { ITEMS, desc } from "../data/items.js";
import { showLog } from "../components/modal.js";

export function selectedAction() {
  return state.swap != null
    ? { swap: state.swap, items: [], skill: null }
    : { items: state.items.slice(), skill: state.skill };
}

export function renderBattle() {
  // setScreen("battle");

  const sameScreen =
    state.screen === "battle" && !!app.querySelector("#submit");

  if (!sameScreen) {
    setScreen("battle");
  }

  let p = state.game.p[0],
    v = preview(p, state.items),
    c = active(v),
    d = C(c.id),
    time =
      state.timer !== null
        ? Math.max(0, Math.ceil((state.deadline - Date.now()) / 1000))
        : state.game.config.turnSeconds;
  if (state.skill != null && c.hp <= recoil(c, state.skill)) state.skill = null;
  let error = validate(p, selectedAction()),
    pending = { items: state.items, skill: state.skill, swap: state.swap };
  const choice = (type, value) => nextSelection(p, pending, type, value);
  const html = renderTemplate("battle", {
    mode: state.game.config.mode === "real" ? "실전" : "연습",
    turn: state.game.turn,
    model: labels[state.game.config.model],
    initiativeColor: state.game.first === 0 ? "green" : "orange",
    initiative: state.game.first === 0 ? "선공" : "후공",
    nextInitiative: state.items.includes("small")
      ? "작은 선두 선택 · 이번 공격 후공"
      : "다음 턴 " + (state.game.first === 0 ? "후공" : "선공"),
    clockColor: time <= 15 ? "red" : "",
    clock: clockText(time),
    ourFighter: fighter(p, false, choice),
    enemyFighter: fighter(state.game.p[1], true),
    name: esc(d.name),
    hp: fmt(c.hp),
    maxHp: fmt(d.hp),
    kaiTag: v.kai ? '<span class="tag">계왕권 적용</span>' : "",
    skills: d.skills
      .map(
        (k, i) =>
          '<button data-skill="' +
          i +
          '" class="skillbtn ' +
          (state.skill === i ? "selected" : "") +
          '" aria-pressed="' +
          (state.skill === i) +
          '" ' +
          (choice("skill", i).error
            ? 'disabled title=\"' + esc(choice("skill", i).error) + '\"'
            : "") +
          "><span><strong>" +
          esc(k.name) +
          "</strong>" +
          (k.estimated ? ' <span class="est">추정</span>' : "") +
          "<small>기술 " +
          (i + 1) +
          " · 반동 " +
          fmt(recoil(c, i)) +
          (v.dbl ? " · 잔상권 추가 공격" : "") +
          "</small></span><b>" +
          fmt(Math.round(k.damage * (v.kai ? 1.3 : 1))) +
          "</b></button>",
      )
      .join(""),
    remainingItems: 4 - p.used,
    itemButtons: keys
      .map((k) => {
        let yes = state.items.includes(k),
          e = choice("item", k).error;
        return (
          '<button data-item="' +
          k +
          '" class="itembtn ' +
          (yes ? "selected" : "") +
          '" aria-pressed="' +
          yes +
          '" ' +
          (e ? 'disabled title="' + esc(e) + '"' : "") +
          ">" +
          itemImg(k) +
          "<span><b>" +
          esc(ITEMS[k]) +
          "</b><small>" +
          desc[k] +
          "</small><small>보유 " +
          p.inv[k] +
          "개" +
          (yes ? " · 선택 ✓" : "") +
          "</small></span></button>"
        );
      })
      .join(""),
    selectedAction:
      state.swap != null
        ? esc(viewCharacter(C(p.team[state.swap].id), p.team[state.swap].seen).name) + " 교체"
        : state.items.map((k) => ITEMS[k]).join(" → ") +
            (state.skill != null
              ? (state.items.length ? " + " : "") +
                esc(d.skills[state.skill].name)
              : "") || "행동을 선택하세요",
    error: error ? esc(error) : "선택한 행동을 확정할 수 있습니다.",
    submitDisabled: error ? "disabled" : "",
  });

  if (sameScreen) {
    patchHTML(app, html);
  } else {
    app.innerHTML = html;
  }

  bind("#showLog", showLog);
  bind("#submit", () => submit(false));
  const select = (type, value) => {
    if (state.screen !== "battle") return;
    let a = nextSelection(
      p,
      { items: state.items, skill: state.skill, swap: state.swap },
      type,
      value,
    );
    if (a.error) return;
    ({ items: state.items, skill: state.skill, swap: state.swap } = a);
    renderBattle();
  };
  bindAll("[data-skill]", (b) => select("skill", +b.dataset.skill));
  bindAll("[data-swap]", (b) => select("swap", +b.dataset.swap));
  bindAll("[data-item]", (b) => select("item", b.dataset.item));
}
