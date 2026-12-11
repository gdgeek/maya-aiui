import test from 'node:test';
import assert from 'node:assert/strict';
import { weekOneStages, sprintGamePresentation } from '../pages/index/catalog.js';
import { roundRandom } from '../pages/index/round-order.js';
import { confirmMs, createRoundState, tapRound, updateRound } from '../pages/index/round-runtime.js';

const stage=weekOneStages[7], {game,duration,tier}=stage;
const make=(seed,g=game)=>createRoundState(g,roundRandom(g.id,seed),
  {duration,tier,difficulty:tier/2,roundSeed:seed});
function picture(s,p,miss=false) {
  const marks=[];
  const ctx=new Proxy({}, {get:(_,name)=>(...args)=>{
    assert.ok(args.every(Number.isFinite));
    if (name==='fillRect' || name==='strokeRect') {
      const [x,y,w,h]=args;
      assert.ok(x>=0 && y>=0 && x+w<=344 && y+h<=84);
    }
    marks.push([name,...args]);
  }});
  const before=structuredClone(s);
  if (miss) game.outcome(ctx,1,s,false,p);
  else game.draw(ctx,p,s);
  assert.deepEqual(s,before);
  return marks;
}
const star=marks=>marks.some(([op,x,y,w,h])=>op==='fillRect' && y===40 && (w===18 || w===8) && x===172-w/2 && h===1);

test('both outlets on either side show the actual last-turn window and allow a later flash',()=>{
  const variants=new Set();
  for(let seed=0;seed<128;seed++) {
    const s=make(seed), plan=game.demo(s);
    variants.add(game.replayVariant(s));
    assert.equal(game.lessonSteps(s).length,plan.length);
    for(const p of plan.slice(0,-1)) {
      assert.equal(star(picture(s,p)),false);
      tapRound(game,p,s);
    }
    const center=plan.at(-1);
    assert.ok(star(picture(s,center)));
    // Follow only the visible star at 25 fps. Either of the next two
    // flashes allows a 220 ms reaction if there is time left on the clock.
    let lit=false, seen=0;
    for(let ms=Math.ceil(center*duration);ms<duration-260;ms+=40) {
      const p=ms/duration;
      const now=star(picture(s,p));
      assert.equal(now,game.hint(p,s).startsWith('黑星'));
      if(now && !lit) {
        const copy=structuredClone(s), at=p+220/duration;
        tapRound(game,at,copy);
        assert.equal(updateRound(game,1,copy).verdict,'win');
        assert.ok(game.perfect(1,copy));
        seen++;
      }
      lit=now;
    }
    assert.ok(seen>=1);
    if(center*duration<2500) assert.ok(seen>=2);
  }
  assert.equal(variants.size,12);
});

test('a dim connection still fills the empty cup and settles in the usual brief hold',()=>{
  for(let seed=0;seed<32;seed++) {
    const s=make(seed), plan=game.demo(s);
    for(const p of plan.slice(0,-1)) tapRound(game,p,s);
    const at=plan.at(-1)+700/duration;
    assert.equal(star(picture(s,at)),false);
    tapRound(game,at,s);
    assert.equal(updateRound(game,at+(confirmMs-1)/duration,s).verdict,null);
    assert.notDeepEqual(picture(s,at),picture(s,at+200/duration));
    assert.equal(updateRound(game,at+(confirmMs+1)/duration,s).verdict,'win');
    assert.equal(game.perfect(1,s),false);
    assert.match(game.precisionReview(1,s),/闪星/);
  }
});

test('misses reveal the target bend without rotating the live pipe or changing ranked play',()=>{
  const raw=stage.chapter.games.find(g=>g.id===game.id);
  const ranked=sprintGamePresentation(raw,stage);
  for(let seed=0;seed<32;seed++) {
    const s=make(seed), marks=picture(s,1,true);
    // The example now replaces the bend with a connected, flowing tube.
    const dirs=[[0,-23],[23,0],[0,23],[-23,0]];
    const [dx,dy]=dirs[s.target], [ex,ey]=dirs[(s.target+1)%4];
    const bends=marks.flatMap((op,i)=>op[0]==='lineTo' && op[1]===172 && op[2]===40
      ? [marks.slice(i-1,i+3)] : []);
    const target=[['moveTo',172+dx,40+dy],['lineTo',172,40],['lineTo',172+ex,40+ey],['stroke']];
    assert.deepEqual(bends,[target,target,target],'only the correct bend remains, with a lit water line');
    const original=make(seed,ranked);
    assert.deepEqual(original,make(seed,raw));
    assert.equal(original.pulseCenter,undefined);
    assert.equal(ranked.lessonSteps,undefined);
    assert.equal(ranked.replayVariant,undefined);
  }
});

test('the last hint never asks for a star beyond the deadline',()=>{
  for(let seed=0;seed<64;seed++) {
    const s=make(seed);
    for(const p of game.demo(s).slice(0,-1)) tapRound(game,p,s);
    if (!star(picture(s,.99))) assert.doesNotMatch(game.hint(.99,s),/等星/);
    tapRound(game,.99,s);
    assert.equal(updateRound(game,1,s).verdict,'win');
  }
});

test('reading just the joint every 90 ms allows a quick clear, waiting for a star, or recovering an extra turn',()=>{
  const variants=new Set();
  for(let seed=0;seed<128;seed++) for(const mode of ['quick','star','recover']) {
    const s=make(seed);
    variants.add(game.replayVariant(s));
    let next=null, overshot=false, turns=0, exact=false, stopped=false;
    for(let ms=0;ms<duration;ms+=90) {
      const p=ms/duration;
      assert.equal(updateRound(game,p,s).verdict,null);
      const marks=picture(s,p);
      const hub=marks.some(([op,x,y,r])=>op==='arc' && x===172 && y===40 && r===7);
      const check=marks.some(([op,x,y])=>op==='lineTo' && x===181 && y===34);
      const lit=star(marks);
      if(hub) assert.equal(Number(check)+Number(lit)+Number(marks.some(([op,x,y])=>op==='lineTo' && x===179 && y===43)),1);
      else assert.ok(!check && !lit);
      if(ms===next) {
        assert.equal(tapRound(game,p,s),null);
        turns++;
        next=null;
        continue;
      }
      if(next!=null) continue;
      if(check) {
        if(mode==='recover' && !overshot) overshot=true;
        else {
          assert.equal(updateRound(game,p+confirmMs/duration,s).verdict,'win');
          stopped=true;
          break;
        }
      } else if(hub && mode==='star') {
        // A small star is about to close. Wait for the next full star.
        if(!marks.some(([op,x,y,w])=>op==='fillRect' && x===163 && y===40 && w===18)) continue;
      }
      if(lit) exact=true;
      next=ms+180;
    }
    assert.ok(stopped);
    assert.equal(turns,s.turnsNeeded+(mode==='recover'?4:0));
    if(mode==='star') assert.ok(exact && game.perfect(1,s));
    if(mode==='recover') assert.ok(overshot && !game.perfect(1,s));
  }
  assert.equal(variants.size,12);
});

test('a shrinking star still scores until it disappears, even if the round opens on its tail',()=>{
  const s=make(5);
  assert.ok(star(picture(s,0)));
  assert.ok(picture(s,0).some(([op,x,y,w])=>op==='fillRect' && x===168 && y===40 && w===8));
  for(const offset of [209,211,469,471]) {
    const p=(s.pulseCenter+offset)/duration, marks=picture(s,p), copy=structuredClone(s);
    const wide=marks.some(([op,x,y,w])=>op==='fillRect' && x===163 && y===40 && w===18);
    assert.equal(wide,offset<210);
    tapRound(game,p,copy);
    assert.equal(star(marks),offset<470);
    assert.equal(game.perfect(1,copy),star(marks));
  }
});
