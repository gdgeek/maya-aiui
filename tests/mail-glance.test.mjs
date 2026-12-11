import test from 'node:test';
import assert from 'node:assert/strict';
import {campaignStages,campaignDuration} from '../pages/index/catalog.js';
import {drawMailOrder} from '../pages/index/campaign-art-a.js';
import {roundRandom} from '../pages/index/round-order.js';
import {playTap} from '../pages/index/round-runtime.js';

const stage=campaignStages[0],g=stage.game;
const make=seed=>g.create(roundRandom(g.id,seed),stage);

function record(draw) {
  const commands=[];
  const c=new Proxy({}, {get:(o,k)=>o[k]??((...args)=>{
    assert.ok(args.every(Number.isFinite));
    commands.push([k,...args,o.fillStyle,o.strokeStyle]);
  })});
  draw(c);
  return commands;
}

function frame(s,p,end=null,still=false) {
  const view={duration:campaignDuration(stage),reducedMotion:still};
  return record(c=>end==null ? g.draw(c,p,s,view) : g.outcome(c,end,s,true,p,view));
}

// Read only the face in the envelope. An open eye is not a white
// window. The long arrow offers a future star and the short one does not.
function read(s,p,still=false) {
  const ops=frame(s,p,null,still);
  const eyes=ops.filter(([op,,y,w,h])=>op==='fillRect' && y===58 && w===4 && h===7);
  const start=ops.findIndex(([op,x,y])=>op==='moveTo' && x===169 && y===51);
  const arrow=start<0?0:ops[start+3][1]-172;
  const star=ops.some(([op,x,y])=>op==='moveTo' && x===172 && y===48);
  return {eyes,arrow,star};
}

test('watching the envelope distinguishes approach, the star and the remaining catch in either direction',()=>{
  const ms=campaignDuration(stage);
  for(let seed=0;seed<128;seed++) {
    const s=make(seed),p=s.center;
    assert.equal(read(s,0).eyes.length,0);
    const {eyes}=read(s,p-.22);
    assert.deepEqual(eyes.map(([,x])=>x),[160-3*s.mailSide,180-3*s.mailSide]);
    const early=structuredClone(s);
    assert.ok(playTap(g,p-.22,early,null).ignored);
    for(const still of [false,true]) {
      const arrows=[-.15,-.06,.06,.11].map(d=>read(early,p+d,still).arrow);
      assert.ok(arrows[0]>10 && arrows[1]>10 && arrows[2]<=10 && arrows[3]>0);
      assert.equal(arrows[0]===arrows[1],still);
      assert.equal(arrows[2]===arrows[3],still);
      if(!still) assert.ok(arrows[0]<arrows[1] && arrows[2]>arrows[3]);
      assert.ok(read(early,p,still).star);
      // A late glance at the short arrow still allows a normal reaction.
      assert.equal(playTap(g,p+.11+220/ms,structuredClone(early),null).verdict,'win');
      assert.equal(playTap(g,p,structuredClone(early),null).verdict,'win');
      assert.ok(g.perfect(p,early));
    }
  }
});

test('the catch begins on the real contact frame and reduced motion keeps the same seal',()=>{
  for(const seed of [0,3]) for(const delta of [-.15,0,.12]) {
    const s=make(seed),p=s.center+delta;
    const live=frame(s,p);
    assert.equal(playTap(g,p,s,null).verdict,'win');
    assert.deepEqual(frame(s,p,0),live);
    assert.notDeepEqual(frame(s,p,.2),frame(s,p,.35));
    const end=frame(s,p,1);
    assert.deepEqual(frame(s,p,0,true),end);
    assert.ok(!end.some(([op,,y])=>op==='moveTo' && y===25));
  }
});

test('the order leaves the same sleeping envelope in place as play begins',()=>{
  const last=record(c=>drawMailOrder(c,1,false));
  assert.notDeepEqual(last,record(c=>drawMailOrder(c,1,true)));
  for(const seed of [0,3,7,12]) {
    const first=frame(make(seed),0);
    assert.deepEqual(first.slice(0,last.length),last);
    assert.ok(first.slice(last.length).some(([op,,,r])=>op==='arc' && r===17));
  }
});

test('on either seal the courier loses his hat only after the catch, in both directions',()=>{
  const sides=new Set();
  for(let seed=0;seed<16;seed++) {
    const s=make(seed);
    sides.add(s.mailSide);
    const hat=ops=>ops.some(([op,x,y])=>op==='translate' && x===-33 && y===-5);
    for(const at of [s.center,s.center+.11]) {
      assert.equal(hat(frame(s,at)),false);
      assert.equal(hat(frame(s,at,.25)),false);
      assert.equal(hat(frame(s,at,1)),true);
      assert.equal(hat(frame(s,at,0,true)),true);
    }
  }
  assert.equal(sides.size,2);
});
