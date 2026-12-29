import { state } from "../state.js";
import { replaceUI } from "../screens/deployment.js";
import { renderBattle, selectedAction } from "../screens/battle.js";
import { available, teamError } from "../screens/setup.js";
import { autoTeam } from "./roster.js";
import { active, cp, makeGame, resolve } from "./battle.js";
import { closeModal } from "../components/modal.js";
import { result } from "../screens/result.js";
import { playDeployment, playEffects, playInitialReveal } from "../screens/animation.js";
import { deployChoice, learnPublic } from "../ai/common.js";
import { chooseAI } from "../ai/index.js";
import { actionsFor, validate } from "./rules.js";
import { $ } from "../components/dom.js";

export function resumePractice() {
  let saved = state.pausedPractice;
  if (!saved) return;
  state.pausedPractice = null;
  ({
    game: state.game,
    history: state.history,
    logs: state.logs,
    items: state.items,
    skill: state.skill,
    swap: state.swap,
    deployPick: state.deployPick,
    aiAction: state.aiAction,
    pausedMs: state.pausedMs,
  } = saved);
  if (saved.screen === "replace") replaceUI();
  else {
    renderBattle();
    startTimer(true);
  }
}

export function start() {
  if (teamError(0) || (state.cfg.manual && teamError(1))) return;
  if (
    state.cfg.mode === "practice" &&
    state.pausedPractice &&
    !confirm("일시정지된 연습 대전 대신 새 대전을 시작할까요?")
  )
    return;
  if (state.cfg.mode === "practice") state.pausedPractice = null;
  try {
    let [b, bl] =
      state.cfg.manual && state.cfg.mode === "practice"
        ? [state.cfg.teams[1].slice(), state.cfg.teams[1].indexOf(state.cfg.leads[1])]
        : autoTeam(
            available(1),
            state.cfg.caps[1],
            state.cfg.mode === "real" ? "v4" : state.cfg.model,
            state.cfg.level,
            Math.random,
            { mode: state.cfg.mode, enemyCap: state.cfg.caps[0] },
          );
    state.game = makeGame(
      state.cfg.teams[0],
      b,
      state.cfg.teams[0].indexOf(state.cfg.leads[0]),
      bl,
      Math.random() < 0.5,
    );
    state.history = [];
    state.logs = [];
    state.game.config = {
      mode: state.cfg.mode,
      caps: state.cfg.caps.slice(),
      turnSeconds: state.cfg.mode === "real" ? 60 : state.cfg.seconds,
      model: state.cfg.mode === "real" ? "v4" : state.cfg.model,
      level: state.cfg.level,
      style: state.cfg.mode === "real" ? "random" : state.cfg.style,
      enemyInfo: "full",
      tie: "random",
    };
    state.game.aiStyle =
      state.game.config.style === "random"
        ? ["balanced", "pressure", "preserve"][
            Math.floor(Math.random() * 3)
          ]
        : state.game.config.style;
    state.game.habits = [{}, {}];
    state.game.habits4 = [{}, {}];
    playInitialReveal(beginTurn);
    window.scrollTo(0, 0);
  } catch (e) {
    alert(e.message);
  }
}

export function beginTurn() {
  stopTimer();
  closeModal();
  state.deadline = 0;
  state.items = [];
  state.skill = null;
  state.swap = null;
  state.deployPick = null;
  state.aiAction = null;
  state.pausedMs = state.game.config.turnSeconds * 1000;
  if (state.game.winner !== null) {
    result();
    return;
  }
  if (state.game.pending) {
    if (active(state.game.p[1]).hp <= 0) {
      playDeployment(1, deployChoice(state.game, 1), beginTurn);
      return;
    }
    if (active(state.game.p[0]).hp <= 0) {
      replaceUI();
      return;
    }
  }
  state.aiAction = chooseAI(state.game, 1, state.game.config.level);
  if (!state.aiAction || validate(state.game.p[1], state.aiAction))
    state.aiAction = actionsFor(state.game.p[1])[0];
  state.history.push({
    state: cp(state.game),
    logLength: state.logs.length,
    action: null,
    ai: cp(state.aiAction),
    events: [],
  });
  renderBattle();
  startTimer();
}

export function startTimer(resume = false) {
  let duration = resume ? state.pausedMs : state.game.config.turnSeconds * 1000;
  stopTimer();
  state.deadline = Date.now() + duration;
  let tick = () => {
    let left = Math.max(0, Math.ceil((state.deadline - Date.now()) / 1000)),
      e = $("#clock");
    if (e) {
      e.textContent = clockText(left);
      e.classList.toggle("red", left <= 15);
    }
    if (left <= 0) {
      stopTimer();
      submit(true);
    }
  };
  state.timer = setInterval(tick, 200);
  tick();
}

export function stopTimer() {
  if (state.timer !== null) state.pausedMs = Math.max(0, state.deadline - Date.now());
  clearInterval(state.timer);
  state.timer = null;
}

export function clockText(s) {
  return (
    String(Math.floor(s / 60)).padStart(2, "0") +
    ":" +
    String(s % 60).padStart(2, "0")
  );
}

export function submit(timeout) {
  if (state.screen !== "battle" || !state.aiAction || state.playback) return;
  let a = timeout
      ? { items: state.items.slice(), skill: null, timeout: true }
      : selectedAction(),
    e = validate(state.game.p[0], a);
  if (e) {
    alert(e);
    return;
  }
  stopTimer();
  closeModal();
  let last = state.history.at(-1),
    frames = [],
    before = cp(state.game.p);
  let h = resolve(state.game, [a, state.aiAction], false, (event, state) =>
    frames.push({ event, state }),
  );
  last.action = cp(a);
  last.events = cp(h.events);
  learnPublic(h, h.events, state.game);
  state.aiAction = null;
  playEffects(frames, before, h, state.game.turn, beginTurn);
}
