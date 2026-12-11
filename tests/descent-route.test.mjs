import assert from 'node:assert/strict';
import test from 'node:test';
import { endlessDescent as game } from '../pages/index/endless-descent.js';

// Read the two arrows from the actual canvas paths. The tip is the point
// furthest from the vertical tail. No game state is exposed to this reader.
function arrows(s) {
  const seen=[];
  let points=[];
  const ctx={
    beginPath() { points=[]; }, closePath() {}, arc() {}, fillRect() {}, stroke() {},
    moveTo(x,y) { points.push([x,y]); }, lineTo(x,y) { points.push([x,y]); },
    fill() {
      if (points.length!==8 || points[0][0]!==points[7][0] ||
          points[0][1]!==points[7][1] || points[1][0]!==points[5][0] ||
          points[2][0]!==points[4][0] || points[6][0]!==points[0][0]) return;
      const [tail,,,tip]=points;
      assert.ok(points.every(([x,y])=>x>82 && x<332 && y>=0 && y<=90));
      seen.push({solid:this.fillStyle==='#ffffff',direction:Math.sign(tip[0]-tail[0]),y:tip[1]});
    },
  };
  game.draw(ctx,0,s);
  return seen;
}

const center=b=>b.x+b.width/2;
const exit=(a,b)=>Math.sign(center(b)-center(a));

test('the preview survives every camera jump and becomes the exit on contact through floor 130',()=>{
  const types=new Set(), turns=new Set();
  let landings=0;
  for (const seed of [.1,.2,.3,.4,.5,.6,.7,.8]) {
    const s=game.create(()=>seed), replay=game.create(()=>seed);
    let last=-1, forecast;
    while (!s.ended && s.floor<130 && s.tick<120*240) {
      let direction=s.direction;
      if (last!==s.floor) {
        const [a,b,c]=s.platforms.filter(p=>!p.spikes && p.floor>=s.floor);
        const [now,next,...extra]=arrows(s);
        assert.deepEqual(extra,[]);
        assert.ok(now?.solid && next && !next.solid);
        assert.ok(now.y>a.y-s.scroll && now.y<b.y-s.scroll);
        assert.ok(next.y>b.y-s.scroll);
        assert.equal(now.direction,exit(a,b));
        assert.equal(next.direction,exit(b,c));
        if (forecast!=null) assert.equal(now.direction,forecast);
        forecast=next.direction;
        // Follow only the displayed exit, including on the starting board.
        direction=now.direction;
        types.add(b.type);
        turns.add([direction,forecast].join('/'));
        landings++;
        last=s.floor;
      }
      const action=direction===s.direction?'step':'tap';
      const t=(s.tick+2)/120;
      game[action](t,s);
      game[action](t,replay);
    }
    assert.equal(s.floor,130);
    assert.equal(s.ended,null);
    assert.deepEqual(s,replay,'drawing cannot consume a seed or alter the run');
  }
  assert.equal(landings,1040);
  assert.deepEqual([...types].sort(),['conveyor','crumble','normal','spring']);
  assert.equal(turns.size,4);
});

test('no stale exit remains after stepping off, breaking a board or ending the run',()=>{
  const s=game.create(()=>.1);
  Object.assign(s,{floor:14,x:177,y:44,grounded:28,platforms:[
    {id:28,floor:14,x:140,y:44,width:64,type:'crumble',age:0},
    {id:30,floor:15,x:190,y:67,width:64,type:'normal'},
    {id:31,floor:15,x:90,y:67,width:32,type:'spikes',spikes:true},
    {id:32,floor:16,x:240,y:90,width:64,type:'normal'},
  ]});
  assert.match(game.hint(0,s),/碎/,'urgent board warnings take precedence');
  assert.equal(arrows(s).length,2);
  s.grounded=null;
  assert.match(game.hint(0,s),/实心.*空心/);
  assert.deepEqual(arrows(s).map(a=>a.solid),[false]);
  s.platforms[0].broken=true;
  assert.deepEqual(arrows(s).map(a=>a.direction),[1]);
  s.ended='fall';
  assert.deepEqual(arrows(s),[]);
});

test('a miss records the crossing side, including after a later reversal, without targeting a passed board',()=>{
  const s=game.create(()=>.19);
  while(!s.missedLedge && !s.ended) game.step((s.tick+1)/120,s);
  const crossing=structuredClone(s.missedLedge);
  assert.equal(crossing.floor,2);
  assert.equal(crossing.side,1);
  assert.deepEqual(arrows(s),[],'no preview points back to the missed surface');
  game.tap(s.tick/120,s);
  game.step(4,s);
  assert.equal(s.ended,'fall');
  assert.deepEqual(s.missedLedge,crossing);
  assert.match(game.endHint(s),/往左/);
  const marks=[];
  game.draw(new Proxy({},{get:(_,op)=>(...args)=>marks.push([op,...args])}),4,s);
  const board=s.platforms.find(p=>p.id===crossing.id);
  const x=Math.min(326,crossing.x), y=board.y-s.scroll-8;
  assert.ok(marks.some(([op,a,b])=>op==='moveTo' && a===x-4 && b===y-4));
  assert.ok(marks.some(([op,a,b])=>op==='lineTo' && a===board.x+board.width-13 && b===y));
});

test('a lower landing clears the earlier miss and an unseen board never gets blamed',()=>{
  const s=game.create(()=>.3);
  Object.assign(s,{x:128,y:34,vy:70,grounded:null,nextY:1e9,platforms:[
    {id:2,floor:1,x:240,y:40,width:60,type:'normal'},
    {id:4,floor:2,x:120,y:63,width:90,type:'normal'},
    {id:6,floor:3,x:230,y:180,width:60,type:'normal'},
  ]});
  game.step(.1,s);
  assert.equal(s.missedLedge.side,-1);
  assert.match(game.endHint({...s,ended:'fall',floor:2}),/偏左，往右/);
  game.step(.4,s);
  assert.equal(s.floor,2);
  assert.equal(s.missedLedge,null);
  game.step(3,s);
  assert.equal(s.ended,'fall');
  assert.equal(s.missedLedge,null);
});
