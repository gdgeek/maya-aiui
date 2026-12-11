import assert from 'node:assert/strict';
import test from 'node:test';
import { gameData } from '../pages/index/game-data.generated.js';
import { campaignBubble, closingFactories } from '../pages/index/night-market-closing.js';
import { weekTwoGames, weekTwoStages } from '../pages/index/night-market.js';
import { roundRandom } from '../pages/index/round-order.js';
import { createRoundFeedback } from '../pages/index/round-feedback.js';
import { openingGuide, playTap, restBoost, tapRound, updateRound } from '../pages/index/round-runtime.js';

const spec=gameData['week-two'].games.find(g=>g.id==='w2-bubble');
const game=campaignBubble(spec), ranked=closingFactories[spec.type](spec);
const create=(g,seed)=>g.create(roundRandom(g.id,seed));

test('the empty return is shorter on glasses, including frames crossing either edge, without shaving a contact',()=>{
  const g=weekTwoStages[13].game;
  assert.equal(ranked.restWindow,undefined);
  for(let seed=0;seed<64;seed++) for(const ms of [6500,9100]) {
    const s={...create(g,seed),duration:ms};
    const firstEnd=(s.bubble+5-68)/470*ms;
    const next=(.5+(s.bubble-s.contact-68)/470)*ms;
    const [start,end,rate]=g.restWindow(s,ms,0);
    assert.ok(start>=firstEnd+319.999 && end<=next-659.999 && rate<=3);
    const saved=(end-start)*(1-1/rate);
    assert.ok(saved>990);
    assert.equal(restBoost(s,ms,0,start-1,g),0);
    assert.equal(restBoost(s,ms,end,ms-end,g),0);
    for(const step of [17,93,630]) {
      let wall=0,elapsed=0;
      while(elapsed<next) {
        elapsed+=step+restBoost(s,ms,elapsed,step,g);
        wall+=step;
      }
      assert.ok(Math.abs(elapsed-wall-saved)<1e-6);
    }
    for(const at of [next+.01,firstEnd+ms/2-.01]) {
      const copy=structuredClone(s);
      assert.ok(g.contactLit(at/ms,copy));
      tapRound(g,at/ms,copy);
      assert.equal(g.restWindow(copy,ms,at),null);
      assert.equal(updateRound(g,1,copy).verdict,'win');
      assert.equal(g.perfect(1,copy),false);
    }
  }
});

test('an empty swipe during the return gets the whole correction before the blade hurries again',()=>{
  const s=create(game,0),ms=s.duration;
  for(const p of [.4,.51]) {
    const copy=structuredClone(s);
    tapRound(game,p,copy);
    assert.match(game.hint(p+.069,copy),/早了|慢了/);
    assert.equal(restBoost(copy,ms,p*ms,.069*ms,game),0);
    // The second swipe leaves too little empty track to hurry at all.
    assert.equal(restBoost(copy,ms,(p+.07)*ms,60,game)>0,p===.4);
    tapRound(game,game.demo(copy)[0]+.5,copy);
    assert.equal(updateRound(game,1,copy).verdict,'win');
  }
});

test('only the campaign shortens a certain exit',()=>{
  for(const [g,expected] of [[weekTwoStages[13].game,'win'],[weekTwoGames[13],null]]) {
    const s=create(g,7), [at]=g.demo(s);
    tapRound(g,at,s);
    assert.equal(updateRound(g,at+550/g.duration,s).verdict,expected);
    assert.equal(updateRound(g,1,s).verdict,'win');
    assert.equal(g.perfect(1,s),true);
  }
});

test('both sweeps keep their layouts, contact windows, exit physics and precision across 128 seeds',()=>{
  for(let seed=0;seed<128;seed++) {
    const initial=create(game,seed);
    assert.deepEqual(initial,create(ranked,seed));
    const [at]=game.demo(initial);
    assert.equal(openingGuide(game,initial,2).at,at);
    const left=(initial.bubble-initial.contact-68)/470;
    const right=(initial.bubble+5-68)/470;
    for(const sweep of [0,.5]) for(const offset of [left-.001,left+.001,at-150/spec.duration,at,at+150/spec.duration,right-.001,right+.001]) {
      const p=sweep+offset, s=structuredClone(initial), old=structuredClone(initial);
      assert.equal(tapRound(game,p,s),null);
      assert.equal(tapRound(ranked,p,old),null);
      assert.equal(s.bubble,initial.bubble);
      assert.equal(s.escaped,false);
      assert.equal(old.glide,undefined);
      const hit=offset>left && offset<right;
      assert.equal(Boolean(s.glide),hit);
      assert.equal(updateRound(ranked,1,old).verdict,hit?'win':'lose');
      if(hit) {
        const delay=(s.glide.end/1200-p)*spec.duration;
        assert.ok(delay>=330 && delay<=530);
        assert.ok(s.glide.end<old.tick);
        assert.equal(updateRound(game,(s.glide.end-1)/1200,s).verdict,null);
        assert.equal(updateRound(game,s.glide.end/1200,s).verdict,'win');
      }
      assert.equal(updateRound(game,1,s).verdict,hit?'win':'lose');
      assert.equal(s.bubble,old.bubble);
      assert.equal(s.velocity,old.velocity);
      assert.equal(game.perfect(1,s),hit && !sweep);
    }
  }
});

test('a miss still allows the return sweep, and an ignored press during the glide preserves earned precision',()=>{
  const s=create(game,8), [at]=game.demo(s);
  tapRound(game,.01,s);
  assert.equal(s.glide,undefined);
  tapRound(game,at+.5,s);
  assert.equal(game.timeout(s),true);
  assert.equal(game.perfect(1,s),false);
  const first=create(game,8);
  const tones=[], feedback=createRoundFeedback(game,spec.duration,name=>tones.push(name));
  const action=playTap(game,at,first,openingGuide(game,first,3));
  assert.equal(action.guide,null);
  feedback.tap(at,first,action.verdict);
  const end=first.glide.end;
  const extra=playTap(game,at+.03,first);
  assert.ok(extra.ignored);
  feedback.tap(at+.03,first,extra.verdict);
  assert.deepEqual(tones,['pop']);
  assert.equal(first.lastPush,at);
  assert.equal(first.glide.end,end);
  assert.equal(game.timeout(first),true);
  assert.equal(first.taps,1);
  assert.equal(game.perfect(1,first),true);
  assert.equal(game.precisionReview(1,first),undefined);
  const premature=create(game,8);
  tapRound(game,.01,premature);
  tapRound(game,at,premature);
  assert.ok(game.timeout(premature));
  assert.equal(game.perfect(1,premature),false);
  assert.ok(game.precisionReview(1,premature));
});

test('a push that would miss the original deadline gets no shortcut and can still be rescued',()=>{
  // A weaker blade places the cutoff inside the second contact window.
  // Two adjacent ticks straddle the last unassisted exit.
  const initial={...game.create(()=>0),force:310.3};
  for(const tick of [778,779]) {
    const s={...initial}, old={...initial}, p=tick/1200;
    tapRound(game,p,s);
    tapRound(ranked,p,old);
    assert.equal(ranked.timeout(old),tick===778);
    assert.equal(old.tick,1200);
    assert.equal(Boolean(s.glide),tick===778);
    assert.equal(game.timeout(structuredClone(s)),tick===778);
    if(tick===779) {
      tapRound(game,p+.01,s);
      assert.ok(s.glide);
      assert.equal(game.timeout(s),true);
      assert.equal(game.perfect(1,s),false);
    }
  }
  const untouched={...initial};
  assert.equal(tapRound(game,1,untouched),'lose');
  assert.equal(untouched.taps,0);
});

test('the glide stays visible, is safe to redraw for help, and resumes identically on coarse or fine frames',()=>{
  const s=create(game,3), [at]=game.demo(s);
  tapRound(game,at,s);
  const copy=JSON.parse(JSON.stringify(s));
  const mid=Math.floor((s.glide.start+s.glide.end)/2);
  for(let i=s.glide.start+1;i<=mid;i++) game.step(i/1200,s);
  game.step(mid/1200,copy);
  assert.deepEqual(copy,s);
  assert.ok(s.bubble>create(game,3).bubble && s.bubble<296);
  assert.match(game.hint(mid/1200,s),/停手/);
  const arcs=[], lines=[];
  let line;
  const ctx={beginPath(){line=[];},moveTo(x,y){line.push(x,y);},lineTo(x,y){line.push(x,y);},
    stroke(){lines.push(line);},arc(x,y,r){arcs.push([x,y,r]);},strokeRect(){},fillRect(){},closePath(){},fill(){}};
  game.draw(ctx,mid/1200,s);
  assert.deepEqual(s,copy);
  const x=172+(s.bubble-172)*(mid-s.glide.start)/(s.glide.end-s.glide.start);
  assert.ok(arcs.some(([u,,r])=>u===x && r===17));
  assert.ok(lines.some(a=>a[0]===x-36 && a[1]===38));
  assert.equal(game.timeout(s),true);
  game.outcome(ctx,0,s,true,1);
  assert.ok(arcs.some(([x,,r])=>x===s.bubble && r===14),'the exit animation continues at the real edge');
});

function face(s,p,reducedMotion=false) {
  const marks=[];
  const c=new Proxy({}, {get:(_,name)=>(...args)=>marks.push([name,...args])});
  game.draw(c,p,s,{reducedMotion});
  return (...point)=>marks.some(m=>m.length>=point.length && point.every((v,i)=>m[i]===v));
}

test('an empty swipe flinches in place but never hides a new opening or promises a third pass',()=>{
  for(let seed=0;seed<64;seed++) {
    const s=create(game,seed), opening=(s.bubble-s.contact-68)/470, edge=(s.bubble+5-68)/470;
    const first=opening-.005;
    tapRound(game,first,s);
    assert.ok(face(s,first)('lineTo',172,49));
    assert.ok(face(s,first,true)('lineTo',172,49));
    assert.ok(face(s,opening+.001)('fill'));
    assert.equal(game.hint(opening+.001,s),'现在刮！');
    const late=edge+.001;
    tapRound(game,late,s);
    assert.match(game.hint(late,s),/等再亮/);
    assert.ok(face(s,late)('lineTo',172,49));
    assert.ok(!face(s,late+.04)('lineTo',172,49));
    const saved=structuredClone(s);
    tapRound(game,edge+.5-1e-7,saved);
    assert.equal(updateRound(game,1,saved).verdict,'win');
    assert.equal(game.perfect(1,saved),false);
    tapRound(game,late+.5,s);
    assert.equal(game.hint(late+.5,s),'错过了');
    assert.equal(updateRound(game,1,s).verdict,'lose');
    assert.equal(game.hint(1,s),'错过了');
  }
});

test('both mouths narrow at the hidden trailing edge while the face stays lit until the last contact',()=>{
  const s=create(game,0), edge=(s.bubble+5-68)/470;
  for(const pass of [0,.5]) {
    const full=edge+pass-.04, late=edge+pass-1e-7;
    const normal=pass?['arc',172,49,4]:['moveTo',172,41];
    assert.ok(face(s,full)(...normal));
    assert.ok(face(s,late,true)(...normal));
    assert.ok(!face(s,late)(...normal));
    assert.ok(face(s,late)('fill'));
    assert.ok(!face(s,late+2e-7)('fill'));
  }
});
