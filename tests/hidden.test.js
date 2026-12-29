import assert from "node:assert/strict";
import { test } from "node:test";
import { CHARACTERS, formationCharacter } from "../js/data/characters.js";
import { C, active, makeGame, resolve, deploy, withFormationStats } from "../js/core/battle.js";
import { lineupError, itemError } from "../js/core/rules.js";
import { rosterFor, teamScore4, formationTrial4, validTrios, quotaDraw } from "../js/core/roster.js";
globalThis.document = { querySelector: () => null };
const { viewCharacter, fighter, slots } = await import("../js/components/character.js");
const { effectCard, replayFighter } = await import("../js/screens/animation.js");
const ids = [72, 73], others = [47, 45];
const a = (skill = null, items = []) => ({skill,items});
test("actual data and common formation stats", () => {
  assert.equal(CHARACTERS.length, 74);
  assert.equal(C(72).hp, 45000);
  assert.equal(C(73).skills[2].damage, 33000);
  assert.equal(formationCharacter(72).hp, formationCharacter(73).hp);
  assert.deepEqual(formationCharacter(72).skills, formationCharacter(73).skills);
  assert.equal(teamScore4([72,...others]), teamScore4([73,...others]));
  assert.equal(formationTrial4([72,...others],0,{ids:[6,14,46],lead:0},0,2),
    formationTrial4([73,...others],0,{ids:[6,14,46],lead:0},0,2));
  assert.equal(C(72).hp, 45000);
  assert.throws(() => withFormationStats(() => {throw Error("test")}));
  assert.equal(C(73).hp, 28000);
  assert(lineupError([72,...others], 45000));
  assert(!lineupError([73,...others], 45000));
  assert.equal(validTrios([72,...others], 45000).length,0);
});
test("BOSS draws and practice exclusion", () => {
  assert(!rosterFor("practice").some(id=>ids.includes(id)));
  assert(rosterFor("real").includes(72));
  let n=41; const rng = ()=>((n=(Math.imul(n,1664525)+1013904223)>>>0)/4294967296);
  let appearances=0;
  for(let i=0;i<1000;i++) {
    const pool = quotaDraw(rosterFor("real"),rng);
    assert.equal(pool.length,30);
    assert(pool.filter(id=>C(id).tier==="BOSS").length<=3);
    appearances+=pool.filter(id=>ids.includes(id)).length;
  }
  assert(appearances>0);
});
test("hidden stays masked, switch reveals exactly once, actual HP preserved", () => {
  let g = makeGame([47,72,73],[6,14,45],0,0);
  const before = g.p[0];
  const html = fighter(before,false);
  assert(html.includes("hidden.png"));
  assert(!html.includes("정성은"));
  assert(!html.includes("브로림"));
  assert(!html.includes("45,000"));
  assert(!html.includes("28,000"));
  assert(html.includes("팀 잔여 HP <b>비공개"));
  assert.equal(viewCharacter(C(72)).hp,null);
  g=resolve(g,[{swap:1,items:[],skill:null},a(null,["tele"])]);
  assert(g.events.find(e=>e.type==="switch").hiddenReveal);
  assert(g.p[0].team[1].seen);
  assert.equal(active(g.p[0]).hp,45000);
  assert(itemError(g.p[0],[],"dbl"));
  assert(itemError(g.p[0],[],"room"));
  assert(fighter(g.p[0],false).includes("정성은"));
  assert(!fighter(g.p[0],false).includes("브로림"));
  g=resolve(g,[{swap:0,items:[],skill:null},a(0)]);
  assert(g.p[0].team[1].seen);
  if(g.pending) deploy(g,0,1);
  else g=resolve(g,[{swap:1,items:[],skill:null},a(0)]);
  assert(!g.events.at(-1).hiddenReveal);
});
test("deployment and initial animation masking", () => {
  const g=makeGame([47,72,73],[6,14,45],0,0);
  active(g.p[0]).hp=0; g.pending=true; deploy(g,0,2);
  const e=g.events.at(-1);
  assert.equal(e.hiddenReveal,true);
  assert(g.p[0].team[2].seen);
  assert(effectCard(e,g.p,g.p).includes("히든 캐릭터 등장!"));
  const p=g.p[0]; p.team[2].seen=false;
  const html=replayFighter(p,p,0,e);
  assert(!html.includes("브로림"));
  assert(html.includes("hidden.png"));
});

test("formation panel masks hidden HP, names and uses true cap", async () => {
  const { fresh, state } = await import("../js/state.js");
  const { teamPanel, teamError } = await import("../js/screens/setup.js");
  const { charInfo } = await import("../js/components/character.js");
  const saved = state.cfg;
  try {
    state.cfg = fresh("real");
    state.cfg.pools = [[72, ...others], [73, ...others]];
    state.cfg.teams[0] = [72, ...others];
    state.cfg.leads[0] = 72;
    state.cfg.caps[0] = 90000;
    let html = teamPanel(0);
    assert(html.includes("히든 캐릭터"));
    assert(html.includes("HP 비공개"));
    assert(html.includes("비공개 / 90,000"));
    assert(!html.includes("정성은"));
    assert(!html.includes("45,000"));
    assert(!html.includes("HP 비공개 HP"));
    assert(!charInfo(C(47)).includes("HP HP"));
    assert.equal(teamError(0), "");
    state.cfg.caps[0] = 45000;
    assert(teamError(0));
  } finally { state.cfg = saved; }
});

test("standalone encyclopedia hides both records", async () => {
  const old = globalThis.document;
  const fields = Object.fromEntries(["dexSearch","dexSort","dexTotal","dexGrid","dexCount"].map(id => [
    "#" + id, {value: id === "dexSort" ? "id" : "", addEventListener() {}}
  ]));
  globalThis.document = {querySelector: s => fields[s] ?? null};
  try {
    await import("../js/screens/encyclopedia.js");
    assert.equal(fields["#dexTotal"].textContent, "총 72명");
    assert.equal(fields["#dexCount"].textContent, "72명");
    const html = fields["#dexGrid"].innerHTML;
    assert(!html.includes("정성은"));
    assert(!html.includes("브로림"));
    assert.equal((html.match(/data-dex-row=/g) || []).length, 72);
  } finally { globalThis.document = old; }
});
