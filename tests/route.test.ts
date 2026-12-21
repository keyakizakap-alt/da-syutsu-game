import {test} from 'node:test';
import assert from 'node:assert/strict';
import {atStation,initialRoute} from '../src/core/months.ts';
import {step,initialState,type GameState} from '../src/core/game.ts';
import {parseSaved,serialize} from '../src/core/save.ts';
import {selectPlan} from '../src/ui/conductor.ts';

test('全33パターンの復帰・ヒント・採点と次駅への移動',()=>{
  const answers=[7,4,32,8,6,20,27,9,52,9,11];
  for(const mode of ['guide','classic','cipher'] as const) for(let i=1;i<12;i++){
    const route={...initialRoute(),view:i,cleared:i,plan:{index:i,mode,ai:true}};
    const state:GameState={...initialState(),scene:'M',route};
    const restored=parseSaved(serialize(state));
    assert.equal(restored.kind,'ok');
    assert.deepEqual(restored.state.route.plan,route.plan);
    const st=atStation(route);
    if(mode==='guide') {assert.equal(st.choices?.length,2);assert.ok(st.choices?.includes(st.answer));}
    if(mode==='cipher') assert.equal(st.answer,String(answers[i-1]));
    assert.equal(step(state,{type:'askHint'}).message,`【ヒント 1/3】${st.hints[0]}`);
    const pass=step(state,{type:'answerStation',value:st.answer});
    assert.equal(pass.state.route.cleared,i+1);
    assert.equal(step(pass.state,{type:'nextStation'}).state.scene,i===11?'S1':'M');
  }
});
test('通信なしでも直前の苦戦と正答速度で切符が変わる',async()=>{
  const r={...initialRoute(),cleared:3,view:2};
  assert.equal((await selectPlan(r,9,false)).mode,'cipher');
  assert.equal((await selectPlan({...r,misses:2},9,false)).mode,'guide');
  assert.equal((await selectPlan(r,45,false)).mode,'classic');
});

import { makeStation,ticketFrom } from '../src/core/ticket.ts';
import { STATIONS } from '../src/core/months.ts';
test('全月・全日付・全移動幅で暦と時刻の正解が一意',()=>{
  for(const base of STATIONS.slice(1))for(const kind of ['weekday','date','remaining','clock'] as const)
    for(let day=1;day<=19;day++)for(let step=1;step<=9;step++){
      const ticket={kind,day,step};
      const s=makeStation(base,ticket,'classic');
      const date=new Date(2026,base.month-1,day+step);
      const answer={weekday:'日月火水木金土'[new Date(2026,base.month-1,day).getDay()]+'曜日',date:Math.min(day+step*2,new Date(2026,base.month,0).getDate())+'日',
        remaining:Math.round((new Date(2026,base.month,1).getTime()-date.getTime())/86400000)*2+'便',
        clock:new Date(2026,0,1,23,60-day+day+step).getMinutes()+'分'}[kind];
      assert.equal(s.answer,answer);
      assert.equal(new Set(s.choices).size,4);
      assert.ok(s.choices?.includes(answer));
      assert.ok(s.hints[2].includes(answer));
    }
});
test('AIの切符は復帰後も同じ問題で採点し、壊れた値は除外',()=>{
  const ticket={kind:'date' as const,day:15,step:7};
  const route={...initialRoute(),view:1,cleared:1,plan:{index:1,mode:'guide' as const,ai:true,ticket}};
  const saved=parseSaved(serialize({...initialState(),scene:'M',route}));
  assert.equal(saved.kind,'ok');
  assert.deepEqual(saved.state.route.plan,route.plan);
  assert.equal(atStation(saved.state.route).choices?.length,2);
  assert.equal(step(saved.state,{type:'answerStation',value:'28日'}).state.route.cleared,2);
  for(const value of [null,{}, {...ticket,step:0},{...ticket,day:-1},{...ticket,kind:'bad'}])assert.equal(ticketFrom(value),undefined);
});

test('10月は大会名と、総数・最後の箱・列車のどれを問うかが分かる',()=>{
  const route={...initialRoute(),view:9,cleared:9};
  for(const mode of ['guide','classic','cipher'] as const){
    const plan={mode,index:9,ai:true};
    const q=atStation({...route,plan});
    assert.match(q.question+q.clue,/愛知・名古屋アジア大会/);
    assert.match(q.question,mode==='cipher'?/最後の箱/:/全部/);
    assert.equal(q.answer,mode==='cipher'?'52':'25');
    assert.match(q.solved,mode==='cipher'?/8×6＋4＝52個/:/8×3＋1＝25/);
    const ticket=atStation({...route,plan:{...plan,ticket:{kind:'clock',day:10,step:5}}});
    assert.match(ticket.clue,/架空の列車/);
    assert.equal(ticket.answer,'5分');
  }
});

import {varyQuestion} from '../src/ui/conductor.ts';
test('再乗車時は同じ設問を避け、ローカルの切符も復帰後に採点できる',()=>{
  for(let index=1;index<12;index++) {
    for(const mode of ['guide','classic','cipher'] as const){
      const plan=varyQuestion({index,mode,ai:false},mode==='cipher'?'cipher':'base');
      assert.ok(plan.ticket);
      assert.equal(plan.ai,false);
      const route={...initialRoute(),view:index,cleared:index,plan};
      const saved=parseSaved(serialize({...initialState(),scene:'M',route}));
      assert.equal(saved.kind,'ok');
      const station=atStation(route);
      assert.deepEqual(atStation(saved.state.route),station);
      assert.equal(step(saved.state,{type:'answerStation',value:station.answer}).state.route.cleared,index+1);
      const again=varyQuestion({...plan,ai:true},plan.ticket.kind);
      assert.notEqual(atStation({...route,plan:again}).question,station.question);
    }
  }
});

test('新版の駅の答えとヒント、保存用の設問IDが一致する',async()=>{
 const {stationOrigin,puzzleOrigin}=await import('../src/core/puzzle-history.ts');
 const answers=['06','12','赤','2','6日','8','月','11','1994年','25','星','りゅ'];
 for(let view=0;view<12;view++){
   const r={...initialRoute(),view,cleared:view};
   const station=atStation(r);
   assert.equal(station.answer,answers[view]);
   assert.ok(station.hints[2].includes(station.answer));
   const origin=stationOrigin(r);
   assert.deepEqual(puzzleOrigin(origin.id),origin);
   assert.equal(step({...initialState(),scene:'M',route:r},{type:'answerStation',value:station.answer}).state.route.cleared,view+1);
 }
});
