import fs from "node:fs";
import vm from "node:vm";
import assert from "node:assert/strict";
import { E } from "./exports.js";
if (!process.argv[2]) throw new Error("Usage: node tests/compare-source.mjs /path/to/original/index.html");
const scripts=[...fs.readFileSync(process.argv[2],"utf8").matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m=>m[1]);
if(scripts.length!==4)throw new Error("Expected four inline scripts in original source");
const old=vm.createContext({console,module:{exports:{}}});
vm.runInContext(scripts.slice(0,3).join("\n")+"\nmodule.exports={...module.exports, CHARACTERS,TOURNAMENT,quotaDraw,drawPool,rosterFor,autoTeam,nextSelection,AI_BOSS_CHANCE};",old);
const O=old.module.exports;
const equal=(a,b)=>assert.equal(JSON.stringify(a),JSON.stringify(b));
const rng=seed=>()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
equal(E.CHARACTERS,O.CHARACTERS);equal(E.TOURNAMENT,O.TOURNAMENT);equal(E.ITEMS,O.ITEMS);equal(E.AI_BOSS_CHANCE,O.AI_BOSS_CHANCE);
for(let i=0;i<200;i++)equal(E.drawPool(E.rosterFor("real"),60000,rng(i)),O.drawPool(O.rosterFor("real"),60000,rng(i)));
let turns=0;
for(let i=0;i<30;i++){
 let g=E.makeGame([6,14,47],[50,18,45],i%3,(i+1)%3,i%2===0),h=O.makeGame([6,14,47],[50,18,45],i%3,(i+1)%3,i%2===0);
 let r=rng(i+200);
 for(let t=0;t<25&&g.winner===null;t++){
  for(let s of [0,1])if(E.active(g.p[s]).hp<=0){let j=g.p[s].team.findIndex(c=>c.hp>0);E.deploy(g,s,j);O.deploy(h,s,j);}
  const a=[0,1].map(s=>{let opts=E.actionsFor(g.p[s]);equal(opts,O.actionsFor(h.p[s]));return opts[Math.floor(r()*opts.length)];});
  let f=[],q=[];g=E.resolve(g,a,false,(e,p)=>f.push({e,p}));h=O.resolve(h,a,false,(e,p)=>q.push({e,p}));equal(g,h);equal(f,q);turns++;
 }
}
let decisions=0;
for(let model of ["v2","v31","v4"])for(let level of ["easy","normal","hard"]){
 let g=E.makeGame([6,47,45],[7,14,47],0,0);g.config={mode:"real",caps:[80000,80000],model};g.habits=[{},{}];g.habits4=[{},{}];
 Math.random=rng(99);old.__rng=rng(99);vm.runInContext("Math.random=__rng",old);
 let a=E.chooseAI(g,1,level,{rng:rng(184)}),b=O.chooseAI(g,1,level,{rng:rng(184)});equal(a,b);decisions++;
}
console.log("PASS exact source parity: 67 characters, tournament model, items, BOSS probabilities, 200 draws, "+turns+" battle turns and "+decisions+" AI decisions.");
