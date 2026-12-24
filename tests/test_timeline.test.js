import assert from 'node:assert/strict';
import { E } from './exports.js';
const {makeGame,resolve,active,C,cp}=E;
const eq=(actual,expected)=>assert.deepEqual(JSON.parse(JSON.stringify(actual)),JSON.parse(JSON.stringify(expected)));
function trace(g,actions){const frames=[],original=JSON.stringify(g);let result=resolve(g,actions,false,(e,p)=>frames.push({e,p}));eq(result,resolve(g,actions));assert.equal(JSON.stringify(g),original);eq(frames.map(x=>x.e),result.events);if(frames.length)eq(frames.at(-1).p.map(p=>[p.team,p.active,p.used,p.inv,p.kai,p.tele,p.dbl]),result.p.map(p=>[p.team,p.active,p.used,p.inv,p.kai,p.tele,p.dbl]));return {frames,result};}
const run=(name,f)=>{f();console.log('PASS',name)};
run('teleport before first attack; dodge zero damage, recoil still applies',()=>{
 let g=makeGame([56,47,45],[6,14,7],0,0);g.first=0;
 let {frames,result}=trace(g,[{items:[],skill:2},{items:['tele'],skill:null}]);
 eq(frames.map(f=>f.e.type),['item','attack']);
 assert.equal(frames[0].e.item,'tele');assert(frames[0].p[1].tele);assert.equal(frames[0].p[0].team[0].hp,g.p[0].team[0].hp);
 assert.equal(frames[1].e.hit,0);assert(frames[1].e.dodged);assert(!frames[1].p[1].tele);assert.equal(active(result.p[0]).hp,active(g.p[0]).hp-C(56).recoil);assert.equal(active(result.p[1]).hp,active(g.p[1]).hp);
});
run('small bean before attacks and changed strike order',()=>{
 let g=makeGame([14,47,45],[6,18,7],0,0);g.first=0;active(g.p[0]).hp=20000;
 let {frames}=trace(g,[{items:['small'],skill:0},{items:[],skill:0}]);eq(frames.map(f=>f.e.type),['item','attack','attack']);assert.equal(frames[0].p[0].team[0].hp,29600);assert.equal(frames[1].e.s,1);assert.equal(frames[2].e.s,0);
});
run('switch before attacks and KO frame uses actual remaining HP',()=>{
 let g=makeGame([56,47,45],[6,18,7],0,0);g.first=0;g.p[1].team[1].hp=100;
 let {frames,result}=trace(g,[{items:[],skill:2},{swap:1,items:[],skill:null}]);eq(frames.map(f=>f.e.type),['switch','attack','kill']);assert.equal(frames[0].p[1].active,1);assert.equal(frames[0].p[1].team[1].hp,100);assert.equal(frames[1].e.hit,100);assert.equal(frames[1].p[1].team[1].hp,0);assert(result.pending);
});
run('awakening followed by kai boost and attack',()=>{
 let g=makeGame([6,47,45],[56,18,7],0,0);g.first=0;let next=C(6).next;
 let {frames}=trace(g,[{items:['room','kai'],skill:2},{items:['tele'],skill:null}]);eq(frames.map(f=>f.e.type),['item','item','item','attack']);assert.equal(active(frames[0].p[0]).id,next);assert.equal(frames[0].e.heal,C(next).hp-C(6).hp);assert(frames[3].e.boost);assert.equal(frames[3].e.hit,0);
});
run('afterimage produces two individual strikes with only first boosted',()=>{
 let id=E.CHARACTERS.find(c=>c.tier==='A'&&c.skills[0].damage>0).id;let g=makeGame([id,47,45],[56,18,7],0,0);g.first=0;
 let {frames}=trace(g,[{items:['kai','dbl'],skill:0},{items:['tele'],skill:null}]);let attacks=frames.filter(f=>f.e.type==='attack');assert.equal(attacks.length,2);assert(attacks[0].e.boost);assert(attacks[0].e.dodged);assert(!attacks[0].e.additional);assert(attacks[1].e.additional);assert(!attacks[1].e.boost);assert.equal(attacks[1].e.hit,C(id).skills[0].damage);
});
run('time-out applies only items; no our attack',()=>{let g=makeGame([14,47,45],[56,18,7],0,0);g.first=0;let {frames}=trace(g,[{items:['small'],skill:null,timeout:true},{items:[],skill:0}]);eq(frames.map(f=>f.e.type),['item','timeout','attack']);assert(!frames.some(f=>f.e.type==='attack'&&f.e.s===0));});
console.log('Timeline engine tests passed');
