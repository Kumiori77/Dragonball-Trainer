import assert from 'node:assert/strict';
import { E } from './exports.js';
function rng(seed){return ()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);}
for(const model of ['v2','v31']){let g=E.makeGame([14,7,45],[50,18,47],0,0);g.config={limit:76000,model};for(let t=0;t<5&&g.winner===null;t++){for(let s=0;s<2;s++)if(E.active(g.p[s]).hp===0)E.deploy(g,s,E.deployChoice(g,s));let a=[0,1].map(s=>E.chooseAI(g,s,'hard',{rng:rng(10+t+s)}));for(let s=0;s<2;s++)assert.equal(E.validate(g.p[s],a[s]),'');g=E.resolve(g,a);E.learnPublic(g,g.events);assert.equal(g.config.model,model);}console.log('PASS '+model+' actions and config persistence');}
