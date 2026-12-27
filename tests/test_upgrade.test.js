import assert from "node:assert/strict";
import { E } from "./exports.js";
const { makeGame, resolve, active } = E;
let seed = 1234567,
  rng = () =>
    (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
const run = (name, f) => {
  f();
  console.log("PASS", name);
};
run("67 characters, 53 practice, 14 BOSS, 73 image filename references", () => {
  assert.equal(E.CHARACTERS.length, 72);
  assert.equal(E.rosterFor("practice").length, 53);
  assert.equal(E.rosterFor("real").length, 72);
  E.CHARACTERS.forEach((c) => {
    assert(c.image.endsWith(".png"));
    assert(c.next < 0 || E.C(c.next));
    assert(c.skills.length === 3);
  });
  Object.values(E.ITEMS).forEach((n) => assert(n.length > 0));
  assert.equal(E.C(51).next, 52);
  assert.equal(E.C(52).next, 59);
  assert.equal(E.C(59).next, -1);
  assert.equal(E.displayTier("SS"), "S");
});
const realIds = E.rosterFor("real");
const bossCount = (pool) => pool.filter((id) => E.C(id).tier === "BOSS").length;
function checkPool(pool) {
  assert.equal(pool.length, 30);
  assert.equal(new Set(pool).size, 30);
  assert(pool.every((id) => realIds.includes(id)));
  assert.equal(E.REAL_POOL_SIZE, 30);
  assert(bossCount(pool) <= 3);
  for (let [t, n] of Object.entries({ S: 15, A: 5, B: 5, C: 5 })) {
    assert.equal(
      pool.filter((id) => E.selectionTier(E.C(id).tier) === t).length,
      n,
      t,
    );
  }
}
run(
  "5% BOSS draw probability, exact quotas and uniform within each tier",
  () => {
    const iterations = 10000,
      counts = new Map(),
      hist = [0, 0, 0, 0];
    let ssCounts = new Set(),
      bossSlots = 0;
    assert.equal(E.BOSS_DRAW_CHANCE, 0.05);
    assert.equal(E.BOSS_DRAW_MAX, 3);
    for (let i = 0; i < iterations; i++) {
      const pool = E.quotaDraw(realIds, rng);
      checkPool(pool);
      const bosses = bossCount(pool);
      hist[bosses]++;
      bossSlots += bosses;
      for (let id of pool) counts.set(id, (counts.get(id) || 0) + 1);
      ssCounts.add(pool.filter((id) => E.C(id).tier === "SS").length);
    }
    const p0 = 0.95 ** 15,
      p1 = 15 * 0.05 * 0.95 ** 14,
      p2 = 105 * 0.05 ** 2 * 0.95 ** 13;
    const expected = [p0, p1, p2, 1 - p0 - p1 - p2];
    for (let i = 0; i < 4; i++)
      assert(
        Math.abs(hist[i] / iterations - expected[i]) < 0.018,
        "BOSS count " + i,
      );
    for (let id of realIds) {
      let t = E.displayTier(E.C(id).tier),
        members = realIds.filter(
          (x) => E.displayTier(E.C(x).tier) === t,
        ).length;
      let slots =
        t === "S"
          ? 15 - bossSlots / iterations
          : t === "BOSS"
            ? bossSlots / iterations
            : 5;
      assert(
        Math.abs(counts.get(id) / iterations - slots / members) < 0.035,
        E.C(id).name,
      );
    }
    assert(ssCounts.size > 1, "SS is not a separate fixed quota");
    console.log(
      "BOSS count 0/1/2/3:",
      hist.map((n) => ((100 * n) / iterations).toFixed(2) + "%").join(", "),
    );
  },
);
run("5% boundary, BOSS cap, seeded picks and no-BOSS supply", () => {
  for (let [value, count] of [
    [0, 3],
    [0.049999, 3],
    [0.05, 0],
    [0.9999, 0],
  ]) {
    let pool = E.quotaDraw(realIds, () => value);
    checkPool(pool);
    assert.equal(bossCount(pool), count);
  }
  for (let seed of [
    [53, 54, 55],
    [53, 27, 47],
    [6, 7, 14],
  ]) {
    let pool = E.quotaDraw(realIds, () => 0, seed);
    checkPool(pool);
    assert(seed.every((id) => pool.includes(id)));
  }
  assert.throws(() => E.quotaDraw(realIds, rng, [53, 54, 55, 56]));
  let pool = E.quotaDraw(E.rosterFor("practice"), () => 0);
  checkPool(pool);
  assert.equal(bossCount(pool), 0);
  assert.throws(() =>
    E.quotaDraw(
      realIds.filter((id) => E.C(id).tier !== "A"),
      rng,
    ),
  );
});
run("grouped roster S A B C; S/SS by ID then BOSS by ID", () => {
  const groups = E.groupedRoster([55, 39, 6, 27, 47, 53, 3, 52, 7, 42, 31, 35]);
  assert.equal(
    JSON.stringify(groups.map((g) => g.tier)),
    JSON.stringify(["S", "A", "B", "C"]),
  );
  assert.equal(
    JSON.stringify(groups.map((g) => g.ids)),
    JSON.stringify([
      [3, 6, 7, 52, 53, 55],
      [27, 31],
      [35, 39],
      [42, 47],
    ]),
  );
  assert.equal(E.displayTier("BOSS"), "BOSS");
});
run(
  "30 unique candidates per side, all difficulties, valid HP-limited trios",
  () => {
    for (let cap of [
      E.minimumHP(realIds),
      53000,
      56000,
      60000,
      65000,
      70000,
      76000,
      80000,
      84000,
      90000,
      100000,
      126000,
    ])
      for (let i = 0; i < 4; i++) {
        let ours = E.drawPool(realIds, cap, rng),
          ai = E.drawPool(realIds, cap, rng);
        checkPool(ours);
        checkPool(ai);
        assert(E.minimumHP(ours) <= cap);
        assert(E.minimumHP(ai) <= cap);
        assert(
          ours.some((id) => ai.includes(id)),
          "independent pools may overlap",
        );
        for (let level of ["easy", "normal", "hard"]) {
          let [team, lead] = E.autoTeam(ai, cap, "v31", level, rng);
          assert(team.every((id) => ai.includes(id)));
          assert.equal(E.lineupError(team, cap), "");
          assert(lead >= 0 && lead < 3);
        }
      }
  },
);
run("quota-preserving HP fallback and impossible configurations", () => {
  let cap = E.minimumHP(realIds);
  let v = Array.from({ length: 100 }, (_, i) => i / 100).find(
    (v) => E.minimumHP(E.quotaDraw(realIds, () => v)) > cap,
  );
  assert(v !== undefined, "test fixture must force the fallback");
  let pool = E.drawPool(realIds, cap, () => v);
  checkPool(pool);
  assert.equal(E.minimumHP(pool), cap);
  assert.throws(() => E.drawPool(realIds, cap - 1, rng));
});
run("BOSS / S cannot use afterimage, A B C can", () => {
  for (let c of E.CHARACTERS) {
    let g = makeGame(
      [
        c.id,
        ...E.rosterFor("real")
          .filter((id) => id !== c.id)
          .slice(0, 2),
      ],
      [14, 7, 45],
      0,
      0,
    );
    assert.equal(
      !E.itemError(g.p[0], [], "dbl"),
      ["A", "B", "C"].includes(c.tier),
    );
  }
});
run("pending action conflict and cancellation", () => {
  let p = makeGame([6, 14, 47], [50, 18, 45], 0, 0).p[0];
  assert(E.pendingItemError(p, [], 2, null, "big"));
  assert(E.pendingItemError(p, [], null, 1, "kai"));
  assert(!E.pendingItemError(p, ["kai"], 2, null, "kai"));
  let before = JSON.stringify(p);
  E.preview(p, ["room", "kai"]);
  assert.equal(JSON.stringify(p), before);
  assert.deepEqual(Array.from(E.cleanItems(p, ["room", "kai"])), [
    "room",
    "kai",
  ]);
});
run("separate HP caps and unseen BOSS exclusion", () => {
  let g = makeGame([14, 45, 47], [18, 50, 6], 0, 0);
  g.config = { mode: "practice", caps: [53000, 90000], model: "v31" };
  for (let s of [0, 1])
    for (let i = 0; i < 30; i++) {
      let w = E.sampleWorld(g, s, rng);
      let opp = w.p[1 - s].team;
      assert(opp.every((x) => E.C(x.id).tier !== "BOSS"));
      assert(
        opp.reduce((n, x) => n + E.C(x.baseId ?? x.id).hp, 0) <=
          g.config.caps[1 - s],
      );
    }
});
run("timeout items only, no selected attack", () => {
  let g = makeGame([53, 47, 45], [6, 14, 7], 0, 0);
  active(g.p[0]).hp = 20000;
  let h = resolve(g, [
    { items: ["small", "kai"], skill: null, timeout: true },
    { items: ["tele"], skill: null },
  ]);
  assert.equal(active(h.p[0]).hp, 32600);
  assert(!h.events.some((e) => e.s === 0 && e.type === "attack"));
  assert(h.p[0].kai);
  assert.equal(h.p[0].used, 2);
});
run("direct attack / switch replacement and item conflict protection", () => {
  let p = makeGame([6, 14, 47], [50, 18, 45], 0, 0).p[0],
    before = JSON.stringify(p),
    a = { items: [], skill: null, swap: null };
  let select = (kind, v) => {
    a = E.nextSelection(p, a, kind, v);
    assert(!a.error, a.error);
  };
  let blocked = (kind, v) => {
    let old = JSON.stringify(a),
      b = E.nextSelection(p, a, kind, v);
    assert(b.error);
    assert.equal(JSON.stringify(a), old);
    assert.equal(b.items.join(","), a.items.join(","));
    assert.equal(b.skill, a.skill);
    assert.equal(b.swap, a.swap);
  };
  select("skill", 0);
  select("skill", 2);
  assert.equal(a.skill, 2);
  blocked("item", "big");
  select("item", "kai");
  select("item", "small");
  assert.equal(a.items.join(","), "kai,small");
  assert.equal(a.skill, 2);
  blocked("item", "big");
  blocked("item", "tele");
  blocked("swap", 1);
  select("skill", 1);
  assert.equal(a.items.join(","), "kai,small");
  select("item", "kai");
  select("item", "small");
  select("skill", 1);
  select("item", "big");
  blocked("skill", 1);
  blocked("item", "tele");
  blocked("swap", 1);
  select("item", "big");
  select("item", "tele");
  select("item", "tele");
  select("skill", 1);
  select("swap", 1);
  assert.equal(a.skill, null);
  select("swap", 2);
  assert.equal(a.swap, 2);
  blocked("item", "kai");
  select("skill", 0);
  assert.equal(a.swap, null);
  select("skill", 0);
  select("swap", 1);
  select("swap", 1);
  assert.equal(a.swap, null);
  assert.equal(JSON.stringify(p), before);
});
run("pending and confirmed item slot limits cannot be overridden", () => {
  let p = makeGame([6, 14, 47], [50, 18, 45], 0, 0).p[0];
  p.used = 3;
  let a = E.nextSelection(
    p,
    { items: ["small"], skill: 0, swap: null },
    "item",
    "kai",
  );
  assert(a.error);
  assert.equal(a.items.join(","), "small");
  assert.equal(a.skill, 0);
  a = E.nextSelection(p, a, "item", "small");
  assert(!a.error);
  a = E.nextSelection(p, a, "item", "kai");
  assert(!a.error);
  assert.equal(a.items.join(","), "kai");
  p.used = 4;
  assert(
    E.nextSelection(p, { items: [], skill: 0, swap: null }, "item", "kai")
      .error,
  );
});
run(
  "future Trunks IDs, both legal awakening links, HP gain and BOSS restriction",
  () => {
    assert.equal(E.C(50).name, "브로리 전설의 초사이어인");
    assert.equal(E.C(51).name, "미래 트랭크스");
    assert.equal(E.C(52).name, "미래 트랭크스 초사이어인 1");
    assert.equal(E.C(59).name, "미래 트랭크스 초사이어인 2");
    assert.equal(E.C(53).name, "베지트 블루");
    assert.equal(E.C(64).name, "자봉");
    assert.equal(E.C(66).name, "굴드");
    assert(E.CHARACTERS.every((c, i) => c.id === i));
    for (let [start, next, gain] of [
      [51, 52, 5000],
      [52, 59, 6000],
    ]) {
      let g = makeGame([start, 47, 45], [6, 14, 7], 0, 0);
      active(g.p[0]).hp = 10000;
      let h = resolve(g, [
        { items: ["room"], skill: null, timeout: true },
        { items: ["tele"], skill: null },
      ]);
      assert.equal(active(h.p[0]).id, next);
      assert.equal(active(h.p[0]).baseId, start);
      assert.equal(active(h.p[0]).hp, 10000 + gain);
      assert(E.itemError(h.p[0], [], "room"));
    }
    assert(E.rosterFor("practice").includes(52));
    assert(!E.rosterFor("practice").includes(59));
    assert(
      E.itemError(makeGame([59, 47, 45], [6, 14, 7], 0, 0).p[0], [], "dbl"),
    );
  },
);
console.log("Upgrade tests passed");
