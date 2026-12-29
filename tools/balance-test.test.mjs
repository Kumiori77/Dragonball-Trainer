import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';

const cli=fileURLToPath(new URL('./balance-test.mjs',import.meta.url));
const root=fileURLToPath(new URL('../',import.meta.url));
function run(args,ok=true) {
  const result=spawnSync(process.execPath,[cli,...args],{cwd:root,encoding:'utf8',timeout:120000});
  assert.ifError(result.error);
  assert.equal(result.status,ok?0:1,result.stdout+'\n'+result.stderr);
  return result;
}
const parse=path=>{
  // The test fixture has no commas or embedded quotes in cell contents.
  const rows=readFileSync(path,'utf8').replace(/^\uFEFF/,'').trim().split(/\r?\n/)
    .map(line=>line.split(',').map(s=>s.slice(1,-1)));
  return rows.slice(1).map(row=>Object.fromEntries(rows[0].map((k,i)=>[k,row[i]])));
};
const base=['--games','2','--level','easy','--seed','777'];
test('검증: 짝수 경기 수, 존재하지 않는 후보 오류',()=>{
  run(['--games','3'],false);
  run(['--variants','Z'],false);
});
test('동일 시드 집계 재현 및 기존 캐릭터 원본 불변',()=>{
  const dir=mkdtempSync(join(tmpdir(),'balance-repro-'));
  try{
    const original=readFileSync(join(root,'js/data/characters.js'));
    const a=join(dir,'a.csv'),b=join(dir,'b.csv');
    const args=[...base,'--mode','fixed','--variants','E','--opponents','hidden:D'];
    run([...args,'--csv',a]);run([...args,'--csv',b]);
    assert.deepEqual(readFileSync(a),readFileSync(b));
    assert.deepEqual(readFileSync(join(root,'js/data/characters.js')),original);
    const [r]=parse(a);
    assert.equal(+r.games,2);assert.equal(+r.wins+(+r.losses)+(+r.unfinished),2);
    assert.equal(r.avgInitialHP,r.avgEnemyInitialHP);
    run([...args,'--csv',a],false);
  }finally{rmSync(dir,{recursive:true,force:true});}
});
test('HP 제한 불충족은 경기 제외, 턴 상한에서 미종료 처리',()=>{
  const dir=mkdtempSync(join(tmpdir(),'balance-cap-'));
  try{
    const csv=join(dir,'result.csv');
    run([...base,'--mode','cap','--variants','E','--opponents','베지트 블루',
      '--caps','56000,90000','--max-turns','1','--csv',csv]);
    const [bad,good]=parse(csv);
    assert.equal(+bad.games,0);assert.equal(+good.games,2);assert.equal(+good.unfinished,2);
    assert.equal(good.winPct,'');
    assert.ok(+good.avgInitialHP<=90000&&+good.avgEnemyInitialHP<=90000);
  }finally{rmSync(dir,{recursive:true,force:true});}
});
test('draw 모드 두 후보와 양 팀 추첨 집계',()=>{
  const dir=mkdtempSync(join(tmpdir(),'balance-draw-'));
  try{
    const csv=join(dir,'draw.csv');
    run([...base,'--mode','draw','--variants','E,D','--csv',csv]);
    const [overall,...rows]=parse(csv);
    assert.equal(+overall.games,2);assert.equal(rows.length,2);
    for(const r of rows){
      assert.equal(+r.drawSides,4);
      assert.ok(+r.appearancePct>=+r.selectionPct);
      assert.ok(+r.games<=4);
    }
  }finally{rmSync(dir,{recursive:true,force:true});}
});
