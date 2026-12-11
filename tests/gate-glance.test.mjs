import test from 'node:test';
import assert from 'node:assert/strict';
import {campaignStages} from '../pages/index/catalog.js';
import {roundRandom} from '../pages/index/round-order.js';
import {createRoundState,tapRound,updateRound} from '../pages/index/round-runtime.js';

const {game,tier,duration}=campaignStages[13];
const make=seed=>createRoundState(game,roundRandom(game.id,seed),{tier,duration,roundSeed:seed});
function picture(s,p,reducedMotion=false) {
  const ops=[], eyes=[];
  const ctx=new Proxy({fillRect(x,y,w,h) {
    ops.push([this.fillStyle,x,y,w,h]);
    if(y===33 && w===5 && h===8 && this.fillStyle==='#080808') eyes.push(x);
  }},{get:(obj,k)=>obj[k]??((...a)=>ops.push([k,...a]))});
  game.draw(ctx,p,s,{reducedMotion});
  return {ops,eyes};
}

test('the first match looks towards the changing lens without predicting its shape',()=>{
  const routes=new Set();
  for(let seed=0;seed<128;seed++) {
    const s=make(seed);
    routes.add(game.replayVariant(s));
    if(!s.startsAligned) tapRound(game,game.demo(s)[0],s);
    const gate=s.gates[0], before=structuredClone(s);
    const other={...s,requests:[s.requests[0],1-s.requests[1]],repeatRoute:!s.repeatRoute};
    for(const [ms,eyes] of [[470,[]],[450,[150,190]],[390,[152,192]],[320,[153,193]],[1,[153,193]]]) {
      const p=gate-ms/duration,frame=picture(s,p);
      assert.deepEqual(frame.eyes,eyes);
      assert.deepEqual(frame,picture(other,p));
      assert.deepEqual(picture(s,p,true).eyes,[]);
    }
    assert.deepEqual(s,before);
    updateRound(game,gate,s);
    assert.equal(s.completed,1);
    assert.deepEqual(picture(s,gate).eyes,[]);
  }
  assert.equal(routes.size,4);
});

test('undoing a match cancels the glance and a correction follows the new crossing',()=>{
  const s=make(0);
  tapRound(game,game.demo(s)[0],s);
  const p=s.gates[0]-300/duration;
  assert.deepEqual(picture(s,p).eyes,[153,193]);
  tapRound(game,p,s);
  assert.deepEqual(picture(s,p).eyes,[]);
  const next=p+110/duration;
  tapRound(game,next,s);
  assert.deepEqual(picture(s,next).eyes,[]);
  assert.deepEqual(picture(s,s.gates[0]-200/duration).eyes,[153,193]);
});

test('the gate closes on the right lens and reopens there on every crossing',()=>{
  for(let seed=0;seed<128;seed++) {
    const s=make(seed);
    const width=p=>{
      const {ops}=picture(s,p,true);
      const bars=ops.filter(([,x,y,w,h])=>h===3 && (y===17 || y===55));
      assert.equal(bars.length,2);
      for(const [,x,,w] of bars) {
        assert.equal(x+w/2,192);
        assert.ok(w>=4 && w<=34);
      }
      return bars[0][3];
    };
    if(!s.startsAligned)tapRound(game,game.demo(s)[0],s);
    const first=s.gates[0];
    assert.ok(width(first-.05)>width(first-.005));
    assert.ok(width(first-.00001)<4.1);
    updateRound(game,first,s);
    assert.ok(width(first)>10);
    if(!s.repeatRoute)tapRound(game,first+.03,s);
    const end=game.finishAt(s);
    assert.ok(width(end-.03)>width(end-.003));
    assert.ok(width(end-.00001)<4.1);
  }
});
