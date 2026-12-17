import {test} from 'node:test';
import assert from 'node:assert/strict';
import {atStation,initialRoute} from '../src/core/months.ts';
import {step,initialState,type GameState} from '../src/core/game.ts';
import {parseSaved,serialize} from '../src/core/save.ts';
import {selectPlan} from '../src/ui/conductor.ts';

test('全33パターンの復帰・ヒント・採点と次駅への移動',()=>{
  const answers=[5*3+7*2+12,32-23,40-25,1+2+4+8+16,48/4*6,106-50,540-107*5,1+9+9+4,(78+5)%8,3*2,13];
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
