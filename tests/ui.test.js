/* Minimal DOM adapter: checks the real rendering/event handlers without a browser.
   Run test_browser.js separately for layout and real browser interaction. */
import fs from "node:fs";
import vm from "node:vm";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { E } from "./exports.js";
const __dirname = fileURLToPath(new URL("..", import.meta.url));
const elems = new Map(),
  roots = new Set();
const attrRE = /([\w-]+)(?:\s*=\s*"([^"]*)")?/g;
class El {
  constructor(tag = "div", attrs = {}) {
    this.tag = tag;
    this.attrs = attrs;
    this.children = [];
    this.dataset = {};
    this.style = {};
    this.scrollTop = 0;
    this.textContent = "";
    this.value = attrs.value || "";
    this.disabled = Object.hasOwn(attrs, "disabled");
    for (let [k, v] of Object.entries(attrs))
      if (k.startsWith("data-")) this.dataset[k.slice(5)] = v;
    let classes = new Set((attrs.class || "").split(" "));
    this.classList = {
      contains: (v) => classes.has(v),
      add: (v) => classes.add(v),
      remove: (v) => classes.delete(v),
      toggle: (v, on) => (on ? classes.add(v) : classes.delete(v)),
    };
  }
  set innerHTML(h) {
    this.html = h;
    this.children = [];
    const tags = /<(\/?)([a-z][\w-]*)(\s[^<>]*?)?>/gi;
    let match,
      stack = [this];
    while ((match = tags.exec(h))) {
      let [, closing, tag, raw] = match;
      if (closing) {
        while (stack.length > 1) {
          let e = stack.pop();
          if (e.tag === tag) break;
        }
        continue;
      }
      let attrs = {};
      for (let a of (raw || "").matchAll(attrRE)) attrs[a[1]] = a[2] ?? "";
      let el = new El(tag, attrs);
      stack.at(-1).children.push(el);
      if (!["img", "input", "br", "hr", "meta", "link", "source"].includes(tag))
        stack.push(el);
    }
  }
  get innerHTML() {
    return this.html || "";
  }
  get firstElementChild() {
    return this.children[0];
  }
  click() {
    if (!this.disabled) this.onclick?.({ target: this });
  }
  change(v) {
    this.value = v;
    this.onchange?.({ target: this });
  }
  input(v) {
    this.value = v;
    this.oninput?.({ target: this });
  }
}
for (let id of ["app", "modalRoot", "headerActions"]) {
  let e = new El("div", { id });
  roots.add(e);
}
function live() {
  let a = [];
  function visit(e) {
    a.push(e);
    e.children.forEach(visit);
  }
  roots.forEach(visit);
  return a;
}
function query(s) {
  if (s.startsWith("#"))
    return live()
      .filter((e) => e.attrs.id === s.slice(1))
      .slice(-1);
  let match = s.match(/^\[([^=\]]+)(?:="([^"]+)")?\]$/);
  if (match)
    return live().filter(
      (e) =>
        Object.hasOwn(e.attrs, match[1]) &&
        (match[2] == null || e.attrs[match[1]] === match[2]),
    );
  throw Error("Unsupported " + s);
}
let ticks = [],
  now = 10000000,
  scheduled = new Map(),
  nextId = 0;
const fakeDate = { now: () => now };
const doc = {
  querySelector: (s) => query(s)[0] || null,
  querySelectorAll: query,
  body: { style: {} },
  addEventListener() {},
};
let scrolls = 0;
const fakeTimers = {
  setInterval: (f) => {
    ticks.push(f);
    return ticks.length;
  },
  clearInterval: () => {},
  setTimeout: (f, ms) => {
    assert.equal(ms, 1000);
    scheduled.set(++nextId, f);
    return nextId;
  },
  clearTimeout: (id) => scheduled.delete(id),
};
Object.assign(globalThis, {
  document: doc,
  window: {
    scrollTo() {
      scrolls++;
    },
  },
  confirm: () => true,
  alert: (m) => {
    throw Error(m);
  },
  ...fakeTimers,
});
Date.now = () => now;
globalThis.fetch = async (url) => ({
  ok: true,
  text: async () => fs.readFileSync(url, "utf8"),
});
const { ready } = await import("../js/main.js");
await ready;
const { state } = await import("../js/state.js");
const files = [
  "components/dom",
  "components/character",
  "components/item",
  "components/modal",
  "router",
  "screens/home",
  "screens/setup",
  "screens/practice",
  "screens/ranked",
  "screens/encyclopedia",
  "screens/battle",
  "screens/animation",
  "screens/deployment",
  "screens/result",
  "core/session",
  "state",
];
const sandbox = Object.assign(
  { console, Date: fakeDate },
  E,
  ...(await Promise.all(files.map((x) => import("../js/" + x + ".js")))),
);
for (const k of Object.keys(state))
  Object.defineProperty(sandbox, k, {
    get: () => state[k],
    set: (v) => {
      state[k] = v;
    },
    configurable: true,
  });
const ctx = vm.createContext(sandbox);
const advance = () => {
  let [id, fn] = scheduled.entries().next().value;
  scheduled.delete(id);
  now += 1000;
  fn();
};
const ev = (x) => vm.runInContext(x, ctx),
  el = (s) => {
    let x = doc.querySelector(s);
    assert(x, s + " missing");
    return x;
  },
  click = (s) => el(s).click(),
  eq = (x, y) => assert.equal(ev(x), y);
function assertPickerGroups(counts, side = 0) {
  let sections = query("[data-pick-tier]");
  assert.deepEqual(
    sections.map((x) => x.dataset["pick-tier"]),
    ["S", "A", "B", "C"],
  );
  assert.deepEqual(
    sections.map((x) => x.children[1].children.length),
    counts,
  );
  let expected = JSON.parse(
    ev("JSON.stringify(groupedRoster(available(" + side + ")))"),
  );
  assert.deepEqual(
    sections.map((x) => x.children[1].children.map((c) => +c.dataset.pick)),
    expected.map((g) => g.ids),
  );
  let html = el("#pickGrid").innerHTML;
  for (let count of counts)
    assert(html.includes('class="pick-group-count">' + count + "명</span>"));
  assert(!html.includes("BOSS "));
  assert(!html.includes("BOSS 포함"));
}
// Check the real event markup for all six item types and both sides.
const css = fs.readFileSync(__dirname + "/css/style.css", "utf8");
assert(!/\.event-item(?=[\s{.,:>])/.test(css), "ambiguous legacy CSS selector");
assert(
  /\.event-card\s*\{\s*width:\s*100%;\s*min-width:\s*0;\s*flex:\s*1 1 100%/.test(
    css,
  ),
);
for (let k of ["big", "small", "kai", "tele", "room", "dbl"])
  for (let side of [0, 1]) {
    let html = ev(
      `(()=>{const k=${JSON.stringify(k)},s=${side};let g=makeGame([32,47,45],[32,14,7],0,0);active(g.p[s]).hp=1000;let before=cp(g.p),state=cp(g.p);applyItem(state[s],k);return effectCard({s,type:'item',item:k,heal:active(state[s]).hp-active(before[s]).hp,text:ITEMS[k]+' 사용'},state,before);})()`,
    );
    let wrapper = new El();
    wrapper.innerHTML = html;
    let card = wrapper.firstElementChild,
      main = card.children[1],
      icon = main.children[0],
      copy = main.children[1];
    assert.equal(card.attrs.class, "event-card event-kind-item");
    assert.equal(icon.attrs.class, "event-item-icon");
    assert.equal(copy.attrs.class, "event-copy");
    assert(icon.firstElementChild.attrs.src.startsWith("img/item/"));
    assert(icon.firstElementChild.attrs.src.endsWith(".png"));
    assert(html.includes(ev("ITEMS[" + JSON.stringify(k) + "]") + " 사용"));
    assert(html.includes(side ? "AI 상대" : "우리 팀"));
    assert(html.includes("event-value"));
  }
console.log(
  "PASS item card CSS isolation, 12 item/side combinations and image URLs",
);
assert.equal(query("[data-menu]").length, 3);
click('[data-menu="dex"]');
assert.equal(query("[data-dex-row]").length, 72);
assert(el("#dexGrid").innerHTML.includes("<table"));
el("#dexSort").change("hp");
assert(
  el("#dexGrid").innerHTML.indexOf("42,000") <
    el("#dexGrid").innerHTML.indexOf("40,000"),
);
el("#dexSearch").input("미래 트랭크스");
assert.equal(query("[data-dex-row]").length, 3);
click("#homeBtn");
click('[data-menu="practice"]');
assert.equal(query("#cap0").length, 0);
assert.equal(query("#cap1").length, 0);
assert.deepEqual(
  el("#capPreset0").children.map((c) => c.attrs.value),
  ["56000", "60000", "70000", "76000", "80000", "90000", "custom"],
);
assert.deepEqual(
  el("#timePreset").children.map((c) => c.attrs.value),
  ["60", "90", "120", "custom"],
);
assert.equal(query("#seconds").length, 0);
eq("cfg.model", "v4");
assert.deepEqual(
  el("#model").children.map((c) => c.attrs.value),
  ["v2", "v31", "v4"],
);
el("#capPreset0").change("76000");
eq("cfg.caps[0]", 76000);
assert.equal(query("#cap0").length, 0);
el("#capPreset0").change("custom");
el("#cap0").change("65555");
eq("cfg.caps[0]", 65555);
el("#capPreset0").change("60000");
assert.equal(query("#cap0").length, 0);
el("#capPreset1").change("56000");
eq("cfg.caps[1]", 56000);
el("#level").change("easy");
el("#timePreset").change("custom");
el("#seconds").change("3");
click('[data-openpick="0"]');
assert.equal(query("[data-pick]").length, 53);
assertPickerGroups([32, 7, 8, 6]);
for (let id of [6, 45, 47]) click('[data-pick="' + id + '"]');
click('[data-lead="6"]');
click("#pickConfirm");
click("#manual");
click('[data-openpick="1"]');
for (let id of [18, 45, 47]) click('[data-pick="' + id + '"]');
click('[data-lead="18"]');
click("#pickConfirm");
click("#start");
eq("screen", "battle");
eq("game.p[1].team.filter(c=>c.seen).length", 1);
assert(scrolls > 0);
assert(
  el("#app").innerHTML.indexOf("battle-confirm") <
    el("#app").innerHTML.indexOf("action-area"),
);
assert.equal(query("[data-swap]").length, 3);
assert(query("[data-swap]").every((e) => e.attrs.class.includes("swap-card")));
assert(!el("#app").innerHTML.includes("확정 시 남은 사용권"));
click('[data-skill="0"]');
eq("skill", 0);
assert(!el('[data-skill="1"]').disabled);
click('[data-skill="1"]');
eq("skill", 1);
click('[data-skill="1"]');
eq("skill", null);
click('[data-skill="0"]');
assert(el('[data-item="big"]').disabled);
click('[data-item="big"]');
eq("skill", 0);
eq("items.length", 0);
click('[data-skill="0"]');
click('[data-item="big"]');
eq('items.join(",")', "big");
assert(el('[data-item="tele"]').disabled);
assert(el('[data-skill="1"]').disabled);
assert(el('[data-swap="1"]').disabled);
click('[data-item="tele"]');
eq('items.join(",")', "big");
click('[data-item="big"]');
click('[data-item="tele"]');
click('[data-item="tele"]');
click('[data-skill="1"]');
eq("skill", 1);
click('[data-swap="1"]');
eq("skill", null);
eq("swap", 1);
click('[data-swap="2"]');
eq("swap", 2);
assert(el('[data-item="kai"]').disabled);
click('[data-item="kai"]');
eq("swap", 2);
eq("items.length", 0);
click('[data-swap="2"]');
click('[data-item="kai"]');
click('[data-item="small"]');
eq('items.join(",")', "kai,small");
click('[data-skill="0"]');
click('[data-skill="1"]');
eq('items.join(",")', "kai,small");
eq("skill", 1);
assert(el('[data-swap="1"]').disabled);
click('[data-item="kai"]');
click('[data-item="small"]');
click('[data-swap="1"]');
eq("skill", null);
click('[data-swap="1"]');
eq("swap", null);
click('[data-item="kai"]');
eq("items.length", 1);
click('[data-item="kai"]');
eq("items.length", 0);
ev("aiAction={items:[],skill:0};history.at(-1).ai=cp(aiAction)");
click('[data-item="small"]');
click('[data-skill="1"]');
click("#showLog");
eq("modal", "log");
now += 3100;
ticks.at(-1)();
eq("history[0].action.timeout", true);
eq("history[0].action.skill", null);
eq('history[0].action.items.join(",")', "small");
eq("screen", "effects");
eq("timer", null);
eq("playback.index", 0);
assert(query("#submit").length === 0);
assert(query("#homeBtn").length === 0);
let turn = ev("game.turn"),
  frames = ev("playback.frames.length"),
  logBefore = ev("logs.length");
assert.equal(scheduled.size, 1);
for (let j = 1; j < frames; j++) {
  advance();
  eq("screen", "effects");
  eq("timer", null);
  eq("game.turn", turn);
  eq("playback.index", j);
}
advance();
eq("logs.length", logBefore + frames - 1);
eq("screen", "battle");
eq("game.turn", turn + 1);
eq("deadline-Date.now()", 3000);
assert.equal(scheduled.size, 0);
ev(
  'stopTimer();game.first=0;aiAction={items:["tele"],skill:null};history.at(-1).ai=cp(aiAction)',
);
click('[data-skill="0"]');
click("#submit");
eq("screen", "effects");
eq("playback.frames[0].event.item", "tele");
eq("timer", null);
assert(el("#eventDisplay").innerHTML.includes("순간이동 사용"));
let beforeSkip = ev("logs.length"),
  remaining = ev("playback.frames.length-1");
click("#skipEffects");
eq("logs.length", beforeSkip + remaining);
eq("screen", "battle");
eq("deadline-Date.now()", 3000);
assert.equal(scheduled.size, 0);
ev(
  "stopTimer();game.p[0].team[game.p[0].active].hp=0;game.pending=true;beginTurn()",
);
assert(el("#deployConfirm").disabled);
let i = ev("game.p[0].team.findIndex(c=>c.hp>0)");
click('[data-deploy="' + i + '"]');
assert(!el("#deployConfirm").disabled);
click('[data-deploy="' + i + '"]');
assert(el("#deployConfirm").disabled);
click('[data-deploy="' + i + '"]');
click("#deployConfirm");
eq("screen", "effects");
eq("playback.frames[0].event.type", "deploy");
eq("timer", null);
click("#skipEffects");
eq("screen", "battle");
click("#homeBtn");
click('[data-menu="practice"]');
click("#resume");
eq("screen", "battle");
click("#homeBtn");
click('[data-menu="real"]');
el("#level").change("normal");
el("#capPreset0").change("custom");
el("#cap0").change("65000");
eq("cfg.caps[1]", 65000);
click("#draw");
assert.equal(query("[data-pick]").length, 30);
eq("cfg.pools[1].length", 30);
assert(el("#app").innerHTML.includes("우리 5% / AI 5%"));
const hasQuotas =
  'cfg.pools.every(p=>Object.entries(REAL_TIER_QUOTAS).every(([t,n])=>p.filter(id=>selectionTier(C(id).tier)===t).length===n)&&new Set(p).size===30&&p.filter(id=>C(id).tier==="BOSS").length<=3)';
eq(hasQuotas, true);
assert(!query("#draw").length);
assert(el("#level").disabled);
let originalPools = ev("JSON.stringify(cfg.pools)");
click("#modalClose");
click('[data-openpick="0"]');
eq("JSON.stringify(cfg.pools)", originalPools);
assertPickerGroups([15, 5, 5, 5]);
assert(
  el("#pickGrid").innerHTML.includes('class="pick-group-count">15명</span>'),
);
let a = ev("validTrios(cfg.pools[0],cfg.caps[0])[0].ids");
for (let id of a) click('[data-pick="' + id + '"]');
click('[data-lead="' + a[0] + '"]');
click("#pickConfirm");
assert(el("#cap0").disabled);
assert(el("#capPreset0").disabled);
click("#start");
eq("game.config.turnSeconds", 60);
eq("game.config.mode", "real");
eq("game.config.model", "v4");
eq("game.p.every((p,s)=>p.team.every(c=>cfg.pools[s].includes(c.id)))", true);
ev("stopTimer();game.winner=1;result()");
assert(!el("#app").innerHTML.includes("비공개"));
assert.equal(query("[data-replay]").length, 0);
assert.equal(query("#export").length, 0);
click("#again");
el("#level").change("hard");
click("#draw");
eq("cfg.pools[0].length", 30);
eq("cfg.pools[1].length", 30);
// All difficulties always use independent 30-card draws.
for (let level of ["easy", "normal", "hard"]) {
  ev(
    'closeModal();cfg=settings.real=fresh("real");cfg.level=' +
      JSON.stringify(level) +
      ";setup()",
  );
  click("#draw");
  eq("cfg.pools[0].length", 30);
  eq("cfg.pools[1].length", 30);
  eq(hasQuotas, true);
}
// Explicit 0/1/2/3 BOSS scenarios: grouped headers remain "15명".
for (let count of [0, 1, 2, 3]) {
  ev(
    'closeModal();cfg=settings.real=fresh("real");cfg.caps=[90000,90000];var rolls=' +
      count +
      ';cfg.pools=[quotaDraw(rosterFor("real"),()=>rolls-->0?0:.5),drawPool(rosterFor("real"),90000)];setup();pickTeam(0)',
  );
  eq('cfg.pools[0].filter(id=>C(id).tier==="BOSS").length', count);
  assertPickerGroups([15, 5, 5, 5]);
  let sCards = el('[data-pick-tier="S"]').children[1].children.map(
    (c) => +c.dataset.pick,
  );
  assert.deepEqual(
    sCards.map((id) => ev("C(" + id + ').tier==="BOSS"')),
    Array(15 - count)
      .fill(false)
      .concat(Array(count).fill(true)),
  );
  if (count) {
    let id = sCards.at(-1),
      name = ev("C(" + id + ").name");
    el("#pickSearch").input(name);
    assert.equal(query("[data-pick-tier]").length, 1);
    assert.equal(el('[data-pick-tier="S"]').children[1].children.length, 1);
    assert(el("#pickGrid").innerHTML.includes("tier-BOSS"));
    click('[data-pick="' + id + '"]');
    assert.equal(el('[data-pick="' + id + '"]').attrs["aria-pressed"], "true");
    click('[data-pick="' + id + '"]');
    assert.equal(el('[data-pick="' + id + '"]').attrs["aria-pressed"], "false");
    el("#pickSearch").input("");
    assertPickerGroups([15, 5, 5, 5]);
  }
  el("#pickSearch").input("없는 이름");
  assert.equal(query("[data-pick]").length, 0);
  assert(el("#pickGrid").innerHTML.includes("검색 결과 없음"));
}
console.log(
  "PASS UI handlers: table, preset/custom inputs, 30-card draws, timed playback, skip, deployment, pause/resume, real result.",
);
