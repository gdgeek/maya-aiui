import assert from 'node:assert/strict';
import test from 'node:test';
import { campaignStages, campaignDuration, chapters, sprintGamePresentation } from '../pages/index/catalog.js';
import { roundRandom } from '../pages/index/round-order.js';
import { openingGuide, tapRound, updateRound } from '../pages/index/round-runtime.js';

const stage = campaignStages.find(({game}) => game.id === 'iq-01');
const { game } = stage;
const make = (seed, rules = game) => rules.create(roundRandom(game.id, seed), stage);

test('every crown route has time to track, settle and select the final lid', () => {
  const routes = new Set();
  for (let seed=0; seed<256; seed++) {
    const s = make(seed);
    assert.deepEqual(s,make(seed));
    const initial = s.displayed[0];
    const duration=campaignDuration(stage,0,0,s);
    routes.add([initial,s.swap,s.swap2].join('/'));
    const order = [0,1,2];
    if (s.swap != null) {
      order.splice(s.swap,2,s.swap+1,s.swap);
      assert.ok(s.reveal*duration >= 1600);
      assert.ok(s.swapStart > s.reveal && (s.swapEnd-s.swapStart)*duration >= 1200);
      assert.ok((s.open-(s.swapEnd2??s.swapEnd))*duration >= 250);
      const waiting={...s};
      assert.equal(tapRound(game,s.swapEnd,waiting),null);
      if(s.swap2!=null) {
        assert.equal(duration,8000);
        assert.ok(s.swap2===0 || s.swap2===1);
        assert.ok((s.swapStart2-s.swapEnd)*duration>=300);
        assert.ok((s.swapEnd2-s.swapStart2)*duration>=1200);
        assert.equal(tapRound(game,s.swapEnd2,waiting),'lose');
        const i=s.swap2;
        [order[i],order[i+1]]=[order[i+1],order[i]];
      } else assert.equal(duration,stage.duration);
    }
    const target = order.indexOf(initial);
    const span = (1-s.open)/3;
    assert.ok(span*duration >= 900);
    assert.equal(s.target,target);
    assert.deepEqual(s.targets,[target]);
    const [at] = game.demo(s);
    assert.equal(openingGuide(game,s,2).at,at);
    for (const shift of [-250,0,250]) {
      const p = at + shift/duration;
      assert.equal(updateRound(game,p,s).verdict,null);
      assert.equal(tapRound(game,p,{...s}),'win');
    }
    for (let i=0;i<3;i++) {
      if (i===target) continue;
      const p = s.open+(i+0.5)*span;
      assert.equal(tapRound(game,p,{...s}),'lose');
      assert.equal(updateRound(game,p,s).verdict,i>target?'lose':null);
    }
  }
  assert.equal(routes.size,21,'each crown start has a still, two single and four double routes');
});

// Capture the positions of each rim and its notches, plus the crown's
// distinctive 30px lower edge. This checks the actual player-facing drawing.
function trace(draw) {
  const rims = [], crowns = [];
  const ctx = new Proxy({
    fillRect(x,y,w,h) {
      if (w===62 && h===5) rims.push({x:x+31,y:y+2,marks:0});
      if (w===4 && h===5) rims.at(-1).marks++;
      if (w===30 && h===3) crowns.push(x+15);
    },
  },{get:(o,k)=>o[k] ?? (()=>{})});
  draw(ctx);
  return {rims,crowns};
}

test('marks move with the lids on separate lanes and the hidden crown only reappears at its destination', () => {
  for (const seed of [0,4,7,8,10,13,32,40,42,63,69,91,102,175]) {
    const s = make(seed);
    const frame = p => trace(ctx=>game.draw(ctx,p,s));
    const start = frame(0);
    assert.deepEqual(start.crowns,[100+85*s.displayed[0]]);
    assert.deepEqual(start.rims.map(r=>r.marks),[1,2,3]);
    for (let step=0;step<=60;step++) {
      const {rims,crowns} = frame(s.swapStart+(s.swapEnd-s.swapStart)*step/60);
      assert.deepEqual(crowns,[]);
      assert.deepEqual(rims.map(r=>r.marks),[1,2,3]);
      const a=rims[s.swap], b=rims[s.swap+1];
      assert.ok(Math.abs(a.x-b.x)>=62 || b.y-a.y>=36);
    }
    if(s.swap2!=null) {
      const middle=frame(s.swapEnd).rims;
      assert.deepEqual(frame(s.swapStart2).rims,middle);
      const a=middle.findIndex(r=>r.x===100+85*s.swap2);
      const b=middle.findIndex(r=>r.x===100+85*(s.swap2+1));
      for(let step=0;step<=60;step++) {
        const {rims,crowns}=frame(s.swapStart2+(s.swapEnd2-s.swapStart2)*step/60);
        assert.deepEqual(crowns,[]);
        assert.deepEqual(rims.map(r=>r.marks),[1,2,3]);
        assert.ok(Math.abs(rims[a].x-rims[b].x)>=62 || rims[b].y-rims[a].y>=36);
      }
    }
    const stopped = frame(s.open);
    assert.deepEqual(stopped.crowns,[]);
    const end = stopped.rims[s.displayed[0]].x;
    assert.equal(end,100+85*s.target);
    const result = trace(ctx=>game.outcome(ctx,1,s,false));
    assert.deepEqual(result.crowns,[end]);
    assert.equal(result.rims[s.target].marks,s.displayed[0]+1);
    for(const rim of stopped.rims) assert.equal(result.rims.find(r=>r.x===rim.x).marks,rim.marks);
  }
});

test('ranked crown rounds retain their original seed stream, instructions and stationary target', () => {
  const original = chapters.flatMap(chapter=>chapter.games).find(entry=>entry.id===game.id);
  const ranked = sprintGamePresentation(original,stage);
  for (let seed=0;seed<32;seed++) {
    const s = make(seed,ranked);
    assert.deepEqual(s,make(seed,original));
    assert.equal(s.swap,undefined);
    assert.equal(s.target,s.displayed[0]);
    assert.doesNotMatch(ranked.instruction(s),/换位/);
  }
});

// Follow only the glasses drawing. Remember the initial position or rim,
// then wait for that lid to turn white. A player chasing precision waits
// for the cut-out jewel instead. No access to the planned route or target.
function readLids(s,p) {
  const rims=[],faces=[],gems=[],crowns=[];
  let x,y;
  const ctx=new Proxy({
    moveTo(a,b){x=a;y=b},
    fill(){
      if(this.fillStyle==='#ffffff' && y===58) faces.push(x+29);
      if(this.fillStyle==='#090909' && y===38) gems.push(x+9);
    },
    fillRect(x,y,w,h) {
      if(w===30 && h===3) crowns.push(x+15);
      if(w===62 && h===5) rims.push({x:x+31,marks:0});
      if(w===4 && h===5) rims.at(-1).marks++;
    }
  },{get:(o,k)=>o[k]??(()=>{})});
  game.draw(ctx,p,s);
  return {rims,faces,gems,crowns};
}

test('one lid carries the choice and its precise beat across all twenty-one routes',()=>{
  for(let seed=0;seed<256;seed++) for(const precise of [false,true]) {
    const s=make(seed),ms=campaignDuration(stage,0,0,s);
    const start=readLids(s,0),[x]=start.crowns;
    const mark=start.rims.find(r=>r.x===x)?.marks;
    let picked=false;
    for(let time=seed%70;time<ms;time+=70) {
      const p=time/ms,frame=readLids(s,p);
      assert.equal(frame.faces.length,p<s.open?0:1);
      if(p>=s.open) assert.deepEqual(frame.crowns,[]);
      const wanted=mark?frame.rims.find(r=>r.marks===mark).x:x;
      if(!(precise?frame.gems:frame.faces).includes(wanted)) continue;
      const tap=(time+150)/ms;
      assert.equal(tapRound(game,tap,s),'win');
      assert.equal(game.perfect(tap,s),precise);
      picked=true;
      break;
    }
    assert.ok(picked);
  }
});

test('once covered, no lid gives away its hidden contents, even between swaps',()=>{
  for(const seed of [2,7,13]) {
    const s=make(seed),other={...s,displayed:[(s.displayed[0]+1)%3],target:(s.target+1)%3};
    const traceAt=(state,p)=>{
      const ops=[];
      game.draw(new Proxy({},{
        get:(_,op)=>(...args)=>ops.push([op,...args]),
        set:(_,op,value)=>{ops.push([op,value]);return true}
      }),p,state);
      return ops;
    };
    const start=s.swapStart??s.open;
    for(let i=0;i<90;i++) {
      const p=start+(1-start)*i/90;
      assert.deepEqual(traceAt(s,p),traceAt(other,p));
      assert.equal(game.hint(p,s),game.hint(p,other));
    }
  }
});
