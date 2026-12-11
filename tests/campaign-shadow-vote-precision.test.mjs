import assert from 'node:assert/strict';
import test from 'node:test';
import { weekOneStages, sprintGamePresentation } from '../pages/index/catalog.js';
import { roundRandom } from '../pages/index/round-order.js';
import { createRoundState, tapRound, updateRound } from '../pages/index/round-runtime.js';

const [shadow,vote] = weekOneStages.slice(5,7);
const make = ({game,tier,duration},seed,rules=game) =>
  createRoundState(rules,roundRandom(game.id,seed),{tier,duration});

function marks(game,p,s) {
  const fills=[];
  let points;
  game.draw({
    beginPath(){points=[];}, moveTo(x,y){points.push([x,y]);}, lineTo(x,y){points.push([x,y]);},
    fill(){fills.push([this.fillStyle,...points]);}, fillRect(x,y,w,h){fills.push([this.fillStyle,x,y,w,h]);},
    strokeRect(){}, arc(){}, closePath(){}, stroke(){},
  },p,s);
  return fills;
}

test('all three umbrellas share the same visible beat, including the two without a shadow', () => {
  const {game,duration}=shadow;
  const slots=new Set();
  for(let seed=0;seed<48;seed++) {
    const initial=make(shadow,seed), [center]=game.demo(initial);
    slots.add(initial.target);
    for(let i=0;i<3;i++) {
      const x=172;
      for(const ms of [-500,-300,0,300,500]) {
        const p=.08+(i+.5)*.92/3+ms/duration;
        const stars=marks(game,p,initial).filter(m=>m.length===9 && m[1][1]===60);
        const lit=Math.abs(ms)<=300;
        assert.deepEqual(stars.map(m=>m[1][0]),lit?[x-34,x+34]:[]);
        const s=structuredClone(initial);
        assert.equal(tapRound(game,p,s),i===s.target?'win':i<s.target?null:'lose');
        assert.equal(game.perfect(1,s),i===s.target && lit,'grade the tap, not the later result frame');
        if(i===s.target && !lit) assert.match(game.precisionReview(1,s),p<center?/稍等/:/还亮/);
      }
    }
    assert.equal(tapRound(game,center,initial),'win');
    assert.ok(game.perfect(center,initial));
  }
  assert.equal(slots.size,3);
});

test('disk precision rewards restraint or one necessary correction, while extra changes still pass', () => {
  const {game}=vote;
  const variants=new Set();
  for(let seed=0;seed<64;seed++) {
    const s=make(vote,seed), initial=s.decision;
    const demo=game.demo(s);
    variants.add([s.truth,demo.length].join('/'));
    assert.equal(demo.length,Number(initial!==s.truth));
    const clean=structuredClone(s);
    for(const p of demo) tapRound(game,p,clean);
    assert.equal(updateRound(game,1,clean).verdict,'win');
    assert.ok(game.perfect(1,clean));
    const extra=structuredClone(s);
    // Overshoot while the first choice is still editable.
    const change=(demo[0]??.42)+.03;
    for(const p of [...demo,change,change+.03]) tapRound(game,p,extra);
    assert.equal(updateRound(game,1,extra).verdict,'win');
    assert.equal(game.perfect(1,extra),false);
    const review=game.precisionReview(1,extra);
    assert.match(review,demo.length?/一次/:/不用点/);
    assert.match(review,s.truth?/勾/:/叉/);
    const wrong=structuredClone(s);
    for(const p of [...demo,change]) tapRound(game,p,wrong);
    assert.equal(updateRound(game,1,wrong).verdict,'lose');
    assert.equal(game.perfect(1,wrong),false);
  }
  assert.equal(variants.size,4);
});

test('an ignored touch before reveal never changes the disk or draws an accepted switch', () => {
  const {game}=vote, s=make(vote,1);
  const before=marks(game,s.reveal,s);
  const choice=s.decision;
  tapRound(game,s.reveal-.001,s);
  assert.equal(s.decision,choice);
  assert.deepEqual(marks(game,s.reveal,s),before);
  tapRound(game,s.reveal,s);
  assert.notEqual(s.decision,choice);
  assert.equal(game.hint(s.reveal,s),'相同留勾，不同留叉');
  assert.ok(marks(game,s.reveal+.02,s).some(m=>m[2]===28 && m[3]>34 && m[4]===34));
});

test('ranked copies keep the original seed, tap and drawing without campaign timing cues', () => {
  for(const stage of [shadow,vote]) {
    const original=stage.chapter.games.find(g=>g.id===stage.game.id);
    const ranked=sprintGamePresentation(original,stage);
    assert.equal(ranked.tap,original.tap);
    assert.equal(ranked.perfect,original.perfect);
    assert.equal(ranked.precisionTip,undefined);
    const a=make(stage,1), b=make(stage,1,ranked);
    assert.equal(a.campaignPrecision,true);
    delete a.campaignPrecision;
    assert.deepEqual(a,b);
    const p=stage.game.demo(a)[0] ?? .5;
    if(stage===shadow) assert.equal(marks(ranked,p,b).some(m=>m.length===9 && m[1][1]===60),false);
    tapRound(ranked,p,b);
    assert.equal(b.umbrellaAt,undefined);
    assert.equal(b.diskChanges,undefined);
  }
});
