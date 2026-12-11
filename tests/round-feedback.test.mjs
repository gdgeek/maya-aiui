import assert from 'node:assert/strict';
import test from 'node:test';
import { createRoundFeedback } from '../pages/index/round-feedback.js';

function fixture(id) {
  const heard = [];
  const feedback = createRoundFeedback({id},5000,name => heard.push(name));
  return {heard,feedback};
}

test('a matching bell echoes before the reward, without scheduling a stale sound', () => {
  for (const late of [false,true]) {
    const {heard,feedback:f} = fixture('iq-03');
    const state = {reveal:0.3,expected:[1,0],completed:0,duration:5000};
    f.update(0,state);
    f.update(0.16,state);
    state.completed++;
    f.tap(0.55,state,null);
    state.completed++;
    f.tap(0.87,state,'win');
    f.finish(true,false,5);
    f.resultFrame(189);
    assert.deepEqual(heard,['high','low','high','low']);
    f.resultFrame(late?500:200);
    f.resultFrame(300);
    assert.deepEqual(heard.slice(4),late?[]:['streak']);
  }
});

test('one ending phrase per verdict, with a distinct fifth clear', () => {
  for (const [hit,precise,combo,name] of [[false,false,0,'lose'],[true,false,4,'win'],
    [true,true,4,'perfect'],[true,true,5,'streak'],[true,false,10,'streak']]) {
    const {heard,feedback:f} = fixture('moon');
    f.finish(hit,precise,combo);
    f.resultFrame(210);
    assert.deepEqual(heard,[name]);
  }
});

test('warning beats yield to an action, a stable solution and deliberate waiting', () => {
  const {heard,feedback:f} = fixture('reality-01');
  const state = {duration:5000};
  f.tap(0.81,state,null);
  f.update(0.83,state);
  f.update(0.88,state);
  f.update(0.92,state);
  f.update(0.94,state);
  assert.deepEqual(heard,['click','beat']);
  const quiet=fixture('reality-01');
  quiet.feedback.update(0.94,{...state,solvedAt:0.91});
  assert.deepEqual(quiet.heard,[]);
  for (const truth of [true,false]) {
    const wait=fixture('strange-01');
    for (const p of [0,0.3,0.83,0.93]) wait.feedback.update(p,{...state,truth,reveal:0.2});
    assert.deepEqual(wait.heard,['click']);
  }
});

test('a silent deadline stays spent after correction, while the next deadline still warns',()=>{
  const heard=[];
  const f=createRoundFeedback({id:'test',handsOff:(_p,s)=>s.wait},5000,n=>heard.push(n));
  f.update(.83,{wait:true});
  f.update(.86,{wait:false});
  assert.deepEqual(heard,[]);
  f.update(.93,{wait:false});
  assert.deepEqual(heard,['beat']);
});
