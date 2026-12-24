import assert from 'node:assert/strict';
import { E } from './exports.js';
const rng=seed=>()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296),r=rng(43);
const ids=E.rosterFor('real'),boss=a=>a.filter(id=>E.C(id).tier==='BOSS').length,run=(n,f)=>{f();console.log('PASS',n)};
run('equal 5% draws retain all quotas, no duplicates, max 3 BOSS',()=>{
 for(let level of ['easy','normal','hard']){
  assert.equal(E.AI_BOSS_CHANCE[level],0.05); let chance=E.AI_BOSS_CHANCE[level],n=3000,hit=0;
  for(let i=0;i<n;i++){
   let pool=E.quotaDraw(ids,r,[],chance);assert.equal(pool.length,30);assert.equal(new Set(pool).size,30);assert(boss(pool)<=3);
   for(let [t,k] of Object.entries({S:15,A:5,B:5,C:5}))assert.equal(pool.filter(id=>E.selectionTier(E.C(id).tier)===t).length,k);
   hit+=Number(boss(pool)>0);
  }
  assert(Math.abs(hit/n-(1-(1-chance)**15))<.035);
  console.log(level,hit/n);
 }
});
run('new team policy accepts only own pool/HP cap; manual/low-cap practice excludes BOSS',()=>{
 for(let [mode,cap,level] of [['real',56000,'hard'],['real',76000,'normal'],['real',90000,'hard'],['practice',60000,'hard'],['practice',E.minimumHP(E.rosterFor('practice')),'hard']]){
  let p=mode==='real'?E.drawPool(ids,cap,r,E.AI_BOSS_CHANCE[level]):E.rosterFor(mode),d={};
  let [team,lead]=E.autoTeam(p,cap,'v4',level,r,{mode,enemyCap:cap,diagnostics:d});
  assert(team.every(id=>p.includes(id)));assert.equal(E.lineupError(team,cap),'');assert(lead>=0&&lead<3);
  if(mode==='practice')assert.equal(boss(team),0);
  console.log(mode,cap,level,team.map(id=>E.C(id).name).join('/'),d);
 }
});
function scenario(){let g=E.makeGame([6,47,45],[7,14,47],0,0);g.config={mode:'real',caps:[80000,80000],model:'v4'};g.habits=[{},{}];g.habits4=[{},{}];return g;}
run('Ver4.0 all levels return legal moves without mutating actual state',()=>{
 for(let level of ['easy','normal','hard']){
  let g=scenario(),old=JSON.stringify(g),d={},a=E.chooseAI(g,1,level,{rng:rng(74),diagnostics:d});assert.equal(JSON.stringify(g),old);assert.equal(E.validate(g.p[1],a),'');assert(a.swap==null||a.skill==null&&!a.items.length);assert(d.worlds<=E.AI4_PROFILES[level].worlds);assert(d.depth<=E.AI4_PROFILES[level].depth);console.log(level,d.worlds,d.nodes,d.depth,d.beam);
 }
});
run('identical visible state and seed => same decision despite different hidden roster',()=>{
 let g=scenario(),h=E.cp(g);h.p[0].team[1]={id:53,baseId:53,hp:42000,seen:false,aw:false};h.p[0].team[2]={id:47,baseId:47,hp:6000,seen:false,aw:false};
 for(let level of ['normal','hard'])assert.equal(JSON.stringify(E.chooseAI(g,1,level,{rng:rng(91)})),JSON.stringify(E.chooseAI(h,1,level,{rng:rng(91)})));
});
run('contextual adaptation uses public resolved events and correct pre-turn situation',()=>{
 let g=scenario(),h=E.resolve(g,[{items:['kai'],skill:1},{items:['tele'],skill:null}]);E.learnPublic(h,h.events,g);
 assert(h.habits4[0][E.situation4(g,0)]);assert.equal(h.habits4[0][E.situation4(g,0)]['kai:1'],1);
 assert.equal(h.habits4[1][E.situation4(g,1)].tele,1);
});
run('actual attack tank/tele/bean/KO routes maintain original invariant',()=>{
 let g=scenario();g.first=0;E.active(g.p[1]).hp=1000;
 let h=E.resolve(g,[{items:[],skill:1},{swap:1,items:[],skill:null}]);
 assert(!h.events.some(x=>x.type==='attack'&&x.s===1));assert(h.events.some(x=>x.type==='switch'&&x.s===1));
 g=scenario();let a={items:['small','kai'],skill:1};assert(!E.validate(g.p[0],a));
});
console.log('Ver4.0 tests passed');
