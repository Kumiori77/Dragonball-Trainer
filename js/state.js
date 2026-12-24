

export const fresh = (mode) => ({
  mode,
  caps: [60000, 60000],
  capPresets: ["60000", "60000"],
  seconds: 60,
  timePreset: "60",
  level: "hard",
  model: "v4",
  style: "random",
  manual: false,
  teams: [[], []],
  leads: [null, null],
  pools: null,
});

export const labels = {
  easy: "하",
  normal: "중",
  hard: "상",
  random: "랜덤",
  balanced: "균형",
  pressure: "압박",
  preserve: "보존",
  v2: "Ver2",
  v31: "Ver3.1",
  v4: "Ver4.0",
};

export const state = {
  settings: {practice: fresh("practice"), real: fresh("real")},
  cfg: null,
  game: null,
  history: [],
  logs: [],
  items: [],
  skill: null,
  swap: null,
  deployPick: null,
  timer: null,
  deadline: 0,
  pausedMs: 0,
  aiAction: null,
  screen: "home",
  pausedPractice: null,
  modal: null,
  dexSort: "id",
  dexSearch: "",
  playback: null,
  playbackTimer: null
};
state.cfg = state.settings.practice;
